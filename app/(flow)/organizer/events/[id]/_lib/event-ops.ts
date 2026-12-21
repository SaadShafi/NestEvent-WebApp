"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, fromCents, isApiError, type Paged } from "@/lib/api";
import { eventFromApi, orderFromApi } from "@/lib/api/mappers";
import type { OrderDto, OrderStatusDto, ScanResultDto, TicketDto } from "@/lib/api/types";
import { useNest } from "@/lib/store";
import type { EventItem, OrderTicket } from "@/lib/types";

/**
 * Organizer event operations (orders, door scanning, refunds, complimentary tickets, door sales)
 * backed by the Nest API. Money in the UI types is dollars (mapped from API cents).
 */

/* ---------- generic loaders ---------- */

/**
 * Runs `load` whenever `key` changes (null = don't load). `reload()` refetches in the background
 * and keeps the current data on screen.
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const [state, setState] = useState<{ key: string | null; data?: T; error?: unknown; done: boolean }>({ key: null, done: false });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!key) return;
    let live = true;
    loadRef.current().then(
      (data) => live && setState({ key, data, done: true }),
      (error) => live && setState((s) => ({ key, data: s.key === key ? s.data : undefined, error, done: true })),
    );
    return () => {
      live = false;
    };
  }, [key, nonce]);

  const fresh = state.key === key;
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((fn: (prev: T | undefined) => T | undefined) => setState((s) => ({ ...s, data: fn(s.data) })), []);
  return {
    data: fresh ? state.data : undefined,
    error: fresh ? state.error : undefined,
    loading: !!key && (!fresh || !state.done),
    reload,
    setData,
  };
}

/** Page-by-page list (`{ data, pagination }`) with "load more". Reloads from page 1 when `key` changes. */
export function usePaged<T>(key: string | null, fetchPage: (page: number) => Promise<Paged<T>>) {
  const fetchRef = useRef(fetchPage);
  useEffect(() => {
    fetchRef.current = fetchPage;
  });
  const first = useLoad<Paged<T>>(key, () => fetchRef.current(1));
  const [more, setMore] = useState<{ key: string | null; base?: Paged<T>; pages: Paged<T>[] }>({ key: null, pages: [] });
  const [loadingMore, setLoadingMore] = useState(false);

  // extra pages belong to the first page they were loaded after; a reload drops them
  const extra = more.key === key && more.base === first.data ? more.pages : [];
  const items = [...(first.data?.data ?? []), ...extra.flatMap((p) => p.data)];
  const last = extra.length ? extra[extra.length - 1].pagination : first.data?.pagination;
  const page = last?.page ?? 1 + extra.length;
  const hasMore = !!last && (last.totalPages != null ? page < last.totalPages : (last.total ?? 0) > items.length);

  const loadMore = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await fetchRef.current(page + 1);
      setMore({ key, base: first.data, pages: [...extra, next] });
    } finally {
      setLoadingMore(false);
    }
  };

  return {
    items,
    total: first.data?.pagination.total,
    loading: first.loading,
    error: first.error,
    hasMore,
    loadingMore,
    loadMore,
    reload: first.reload,
  };
}

/* ---------- event ---------- */

export type OpsEventStatus = "loading" | "ready" | "missing" | "error";

/** Loads the event from the API (GET /events/:id), keeps the store copy fresh and returns it. */
export function useOpsEvent(id: string) {
  const cached = useNest((s) => s.events.find((e) => e.id === id));
  const res = useLoad<EventItem>(id, async () => {
    const ev = eventFromApi(await api.events.get(id));
    useNest.getState().upsertEvents([ev]);
    return ev;
  });
  const missing = !!res.error && (isApiError(res.error, "NOT_FOUND") || isApiError(res.error, "INVALID_ID") || isApiError(res.error, "EVENT_NOT_FOUND") || (isApiError(res.error) && res.error.status === 404));
  const event = res.data ?? (res.error ? undefined : cached);
  const status: OpsEventStatus = res.data ? "ready" : missing ? "missing" : res.error ? "error" : "loading";
  const { setData } = res;
  const setEvent = useCallback(
    (ev: EventItem) => {
      useNest.getState().upsertEvents([ev]);
      setData(() => ev);
    },
    [setData],
  );
  return { event, status, error: res.error, reload: res.reload, setEvent };
}

/* ---------- orders ---------- */

export type OrderSource = OrderDto["source"];
export type RefundStatus = "pending" | "refunded" | "declined";

export interface OpsOrder {
  id: string;
  number: string;
  eventId: string;
  organizationId: string;
  buyerName: string;
  buyerAvatar?: string;
  buyerEmail?: string;
  buyerPhone?: string;
  /** one row per issued ticket when the API returned tickets, otherwise one per order line */
  tickets: OrderTicket[];
  tax: number;
  total: number;
  createdAt: string;
  source: OrderSource;
  status: OrderStatusDto;
  refund?: RefundStatus;
  ticketCount: number;
  scannedCount: number;
  raw: OrderDto;
}

export function refundStatusOf(status: OrderStatusDto): RefundStatus | undefined {
  if (status === "refund_requested") return "pending";
  if (status === "refunded" || status === "partially_refunded") return "refunded";
  if (status === "refund_declined") return "declined";
  return undefined;
}

export function opsOrder(o: OrderDto): OpsOrder {
  const order = orderFromApi(o);
  const scanned = o.tickets?.filter((t) => t.scannedAt || t.status === "used").length;
  return {
    id: o.id,
    number: o.orderNumber.startsWith("#") ? o.orderNumber : `#${o.orderNumber}`,
    eventId: o.eventId,
    organizationId: o.organizationId,
    buyerName: order.buyer?.name || o.contact?.email || (o.source === "door" ? `Door Sale · ${o.door?.tender === "card" ? "Card" : "Cash"}` : "Guest"),
    buyerAvatar: o.buyer?.avatar,
    buyerEmail: o.buyer?.email ?? o.contact?.email,
    buyerPhone: o.buyer?.phone ?? o.contact?.phone,
    tickets: order.tickets,
    tax: fromCents(o.tax),
    total: fromCents(o.total),
    createdAt: o.createdAt,
    source: o.source,
    status: o.status,
    refund: refundStatusOf(o.status),
    ticketCount: o.ticketCount ?? order.tickets.reduce((n, t) => n + t.qty, 0),
    scannedCount: o.scannedCount ?? scanned ?? 0,
    raw: o,
  };
}

export interface OrderQuery {
  status?: OrderStatusDto;
  source?: OrderSource;
  q?: string;
}

/** GET /organizations/:orgId/orders?eventId=… (paged). */
export function useEventOrders(event: EventItem | undefined, query: OrderQuery = {}) {
  const orgId = event?.organizationId;
  const key = event && orgId ? `${orgId}:${event.id}:${query.status ?? ""}:${query.source ?? ""}:${query.q ?? ""}` : null;
  const list = usePaged<OrderDto>(key, (page) =>
    api.orders.ofOrganization(orgId!, { eventId: event!.id, status: query.status, source: query.source, q: query.q || undefined, page, limit: 50 }),
  );
  return { ...list, orders: list.items.map(opsOrder) };
}

/* ---------- refunds ---------- */

const REFUND_REASON: Record<string, string> = {
  cannot_attend: "I can no longer attend.",
  scheduling_conflict: "Scheduling conflict.",
  found_better_option: "Found a better option.",
  personal_emergency: "Personal emergency.",
  other: "Other",
};

export interface RefundRequest {
  id: string;
  order: OpsOrder;
  reason: string;
  requestedAt: string;
  status: RefundStatus;
}

export function refundRequestOf(o: OrderDto): RefundRequest {
  const order = opsOrder(o);
  const key = o.refund?.reason ?? "";
  const label = REFUND_REASON[key] ?? (key ? key.replace(/_/g, " ") : "No reason given");
  const note = typeof o.refund?.note === "string" ? o.refund.note : "";
  return {
    id: o.id,
    order,
    reason: note ? (key === "other" ? note : `${label} — ${note}`) : label,
    requestedAt: o.refund?.requestedAt ?? o.createdAt,
    status: order.refund ?? "pending",
  };
}

/** GET /organizations/:orgId/refund-requests?eventId=…&tab=… (paged). */
export function useRefundRequests(event: EventItem | undefined, tab: "pending" | "resolved" | "all") {
  const orgId = event?.organizationId;
  const key = event && orgId ? `${orgId}:${event.id}:${tab}` : null;
  const list = usePaged<OrderDto>(key, (page) => api.orders.refundRequests(orgId!, { eventId: event!.id, tab, page, limit: 50 }));
  return { ...list, refunds: list.items.map(refundRequestOf) };
}

/** Summary used by the event page (pending refund badge). */
export function useEventOps(event: EventItem | undefined) {
  const { refunds } = useRefundRequests(event, "pending");
  return { refunds };
}

/* ---------- scanning ---------- */

export type ScanOutcome =
  | { state: "valid" | "already"; ticket: TicketDto; holderName: string; holderAvatar?: string; scannedAt: string; raw: ScanResultDto }
  | { state: "invalid"; code: string; reason: string; raw?: ScanResultDto };

const fmtDateTime = (iso?: string) =>
  iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";

/** Human reason for a scan result that does not admit the guest. */
export function scanReason(res: ScanResultDto): string {
  const v = res.ticket?.validity;
  switch (res.result) {
    case "invalid":
      return "No ticket with this code exists for this event.";
    case "wrong_event":
      return "This ticket belongs to a different event.";
    case "not_valid":
      return res.message || "This ticket isn't valid for entry.";
    case "expired":
      return v?.validUntil ? `This ticket expired on ${fmtDateTime(v.validUntil)} and is no longer valid for entry.` : "This ticket has expired and is no longer valid for entry.";
    case "not_yet_valid":
      return v?.validFrom ? `This ticket is only valid from ${fmtDateTime(v.validFrom)}.` : "This ticket isn't valid yet.";
    case "revoked":
      return "This ticket was revoked and is no longer valid.";
    case "refunded":
      return "This ticket was refunded and is no longer valid.";
    case "refund_pending":
      return "A refund is pending for this ticket, so it can't be checked in.";
    default:
      return res.message || "This ticket can't be checked in.";
  }
}

const holderOf = (res: ScanResultDto) => {
  const h = res.holder ?? {};
  const name = (typeof h.name === "string" && h.name) || res.ticket?.holderName || (typeof h.email === "string" ? h.email : "") || "Guest";
  return { holderName: name, holderAvatar: typeof h.avatar === "string" ? h.avatar : undefined };
};

/** POST /events/:id/scan → outcome for the scanner UI. Network/API errors throw. */
export async function scanTicket(eventId: string, code: string): Promise<ScanOutcome> {
  const res = await api.tickets.scan(eventId, code.trim());
  if ((res.result === "valid" || res.result === "already_used") && res.ticket) {
    stashScan(res);
    return {
      state: res.result === "valid" ? "valid" : "already",
      ticket: res.ticket,
      ...holderOf(res),
      scannedAt: res.ticket.scannedAt ?? new Date().toISOString(),
      raw: res,
    };
  }
  return { state: "invalid", code: code.trim(), reason: scanReason(res), raw: res };
}

/** The holder screen reads the last scan of an order (door managers can't open host order detail). */
const scanKey = (orderId: string) => `nest:scan:${orderId}`;

function stashScan(res: ScanResultDto) {
  if (!res.ticket) return;
  try {
    sessionStorage.setItem(scanKey(res.ticket.orderId), JSON.stringify(res));
  } catch {
    /* storage unavailable */
  }
}

export function readScan(orderId: string): ScanResultDto | null {
  try {
    const raw = sessionStorage.getItem(scanKey(orderId));
    return raw ? (JSON.parse(raw) as ScanResultDto) : null;
  } catch {
    return null;
  }
}

/** Code to send to /scan for a ticket row: the QR payload when known, else the plain code. */
export const scanCodeOf = (t: Pick<OrderTicket, "qrPayload" | "code">) => t.qrPayload || t.code;

/** True when the row is a real issued ticket (not an order line placeholder). */
export const isIssued = (t: OrderTicket) => !!t.status;

/* ---------- door sales hand-off ---------- */

const saleKey = (orderId: string) => `nest:door-sale:${orderId}`;

export function stashSale(orderId: string, value: unknown) {
  try {
    sessionStorage.setItem(saleKey(orderId), JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export function readSale<T>(orderId: string): T | null {
  try {
    const raw = sessionStorage.getItem(saleKey(orderId));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/* ---------- formatting ---------- */

/** "Aug 30, 7:30 AM" — scan / order timestamps. */
export function stamp(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  })}`;
}

export const ticketCount = (o: OpsOrder) => o.ticketCount;

/** "VIP × 2, General" — grouped by ticket type. */
export const ticketLabel = (o: Pick<OpsOrder, "tickets">) => {
  const by = new Map<string, number>();
  for (const t of o.tickets) by.set(t.ticketTypeName, (by.get(t.ticketTypeName) ?? 0) + t.qty);
  return [...by.entries()].map(([name, qty]) => (qty > 1 ? `${name} × ${qty}` : name)).join(", ");
};

/** Short ticket-type tag for refund cards: "General" → "GA", "VIP" → "VIP", "Early Bird" → "EB". */
export function ticketTag(name: string) {
  if (/general/i.test(name)) return "GA";
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  return name.length <= 4 ? name.toUpperCase() : name.slice(0, 2).toUpperCase();
}
