"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import type { OrderDto, RefundReason } from "@/lib/api/types";
import { formatEventDate, money } from "@/lib/data";
import type { EventItem, GuestRefundStatus, Order } from "@/lib/types";
import { cn } from "@/lib/utils";
import { IconCalendar, IconCheck, IconClose, IconPin, IconWarn } from "@/components/ui/icons";

export const REFUND_REASONS = [
  "I can't attend the event anymore",
  "Event date or time changed",
  "Event was cancelled",
  "Purchased by mistake",
  "Other (please specify)",
];

/** UI reason → API enum. Reasons without an exact match go as `other` with the reason in the note. */
export const REFUND_REASON_API: Record<string, RefundReason> = {
  [REFUND_REASONS[0]]: "cannot_attend",
  [REFUND_REASONS[1]]: "scheduling_conflict",
  [REFUND_REASONS[2]]: "other",
  [REFUND_REASONS[3]]: "other",
  [REFUND_REASONS[4]]: "other",
};

const REASON_LABEL: Record<RefundReason, string> = {
  cannot_attend: REFUND_REASONS[0],
  scheduling_conflict: REFUND_REASONS[1],
  found_better_option: "Found a better option",
  personal_emergency: "Personal emergency",
  other: "Other",
};

/** Note sent with the request: preset reasons that map to `other` keep their wording in front of the details. */
export function refundNote(reason: string, details: string) {
  const d = details.trim();
  if (REFUND_REASON_API[reason] !== "other" || reason === REFUND_REASONS[REFUND_REASONS.length - 1]) return d || undefined;
  return d ? `${reason}: ${d}` : reason;
}

/** The refund as the screens show it, from the order's status and `order.refund`. */
export interface RefundView {
  status: GuestRefundStatus;
  reason: string;
  details?: string;
  refundedAmount?: number;
}

export function refundFromOrder(o: OrderDto): RefundView | null {
  const status: GuestRefundStatus | null =
    o.status === "refund_requested"
      ? "pending"
      : o.status === "refunded" || o.status === "partially_refunded"
        ? "refunded"
        : o.status === "refund_declined"
          ? "declined"
          : null;
  if (!status) return null;
  const apiReason = o.refund?.reason as RefundReason | undefined;
  let reason = apiReason ? (REASON_LABEL[apiReason] ?? apiReason) : "—";
  let details = o.refund?.note?.trim() || undefined;
  // "Event was cancelled: …" style notes carry the preset reason the guest picked
  const preset = details && apiReason === "other" ? REFUND_REASONS.slice(0, -1).find((r) => details === r || details!.startsWith(`${r}: `)) : undefined;
  if (preset) {
    reason = preset;
    details = details!.slice(preset.length + 2).trim() || undefined;
  }
  return { status, reason, details, refundedAmount: o.refundedAmount ? o.refundedAmount / 100 : undefined };
}

/** "VIP × 2, General × 1" — issued tickets are one row each, so count them per type. */
export function ticketSummary(order: Order) {
  const by = new Map<string, number>();
  for (const t of order.tickets) by.set(t.ticketTypeName, (by.get(t.ticketTypeName) ?? 0) + t.qty);
  return [...by.entries()].map(([name, n]) => `${name} × ${n}`).join(", ");
}

/** Small horizontal event summary used at the top of the refund screens. */
export function RefundEventCard({ event, order }: { event: EventItem; order: Order }) {
  const count = order.tickets.reduce((n, t) => n + t.qty, 0);
  return (
    <div className="flex items-center gap-4 rounded-[24px] border border-border bg-surface-2 p-2 pr-5">
      <span className="relative h-[100px] w-[110px] shrink-0 overflow-hidden rounded-[18px]">
        <Image src={event.cover} alt="" fill sizes="110px" className="object-cover" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-[20px] font-semibold text-text">{event.title}</span>
        <span className="flex items-center gap-2 text-[14px] text-muted">
          <IconCalendar size={15} className="shrink-0" />
          {formatEventDate(event)}
        </span>
        <span className="flex items-center gap-2 truncate text-[14px] text-muted">
          <IconPin size={15} className="shrink-0" />
          {event.venue || event.location.address}
        </span>
      </div>
      <span className="hidden shrink-0 text-right sm:flex sm:flex-col">
        <span className="text-[18px] font-semibold text-text">{money(order.total)}</span>
        <span className="text-xs text-dim">
          {count} {count === 1 ? "Ticket" : "Tickets"}
        </span>
      </span>
    </div>
  );
}

export function RadioRow({ checked, onClick, children }: { checked: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onClick}
      className={cn(
        "flex min-h-[60px] items-center justify-between gap-4 rounded-full border bg-surface px-6 text-left text-[15px] transition",
        checked ? "border-accent text-accent" : "border-transparent text-text hover:bg-surface-3",
      )}
    >
      {children}
      <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full", checked ? "bg-accent/25" : "bg-[#3a3a3a]")}>
        <span className={cn("h-3 w-3 rounded-full", checked ? "bg-accent" : "bg-[#555]")} />
      </span>
    </button>
  );
}

const STATUS_COPY: Record<GuestRefundStatus, { label: string; cls: string; icon: ReactNode }> = {
  pending: { label: "Under Review", cls: "bg-accent/15 text-accent", icon: <IconWarn size={14} /> },
  refunded: { label: "Approved", cls: "bg-[#1f3d25] text-[#7be495]", icon: <IconCheck size={14} /> },
  declined: { label: "Declined", cls: "bg-[#2a1616] text-danger", icon: <IconClose size={14} /> },
};

export function RefundStatusBadge({ status }: { status: GuestRefundStatus }) {
  const s = STATUS_COPY[status];
  return (
    <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium", s.cls)}>
      {s.icon}
      {s.label}
    </span>
  );
}

export function DetailRow({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 py-3 text-[15px]">
      <span className="shrink-0 text-dim">{k}</span>
      <span className="min-w-0 text-right text-text">{v}</span>
    </div>
  );
}

/** Order ID / Ticket / Amount / Status card shown on Sent + Status. */
export function RequestDetails({ order, refund, number }: { order: Order; refund: RefundView; number: string }) {
  return (
    <div className="flex flex-col divide-y divide-border rounded-[24px] bg-surface-2 px-6 py-2">
      <DetailRow k="Order ID" v={number} />
      <DetailRow k="Ticket" v={ticketSummary(order)} />
      <DetailRow k="Amount" v={<span className="font-semibold">{money(order.total)}</span>} />
      {refund.status === "refunded" && refund.refundedAmount != null && (
        <DetailRow k="Refunded" v={<span className="font-semibold">{money(refund.refundedAmount)}</span>} />
      )}
      <DetailRow k="Reason" v={refund.reason} />
      {refund.details && <DetailRow k="Additional Details" v={refund.details} />}
      <div className="flex items-center justify-between gap-6 py-3 text-[15px]">
        <span className="text-dim">Status</span>
        <RefundStatusBadge status={refund.status} />
      </div>
    </div>
  );
}
