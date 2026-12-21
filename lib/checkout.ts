"use client";

/**
 * Guest checkout helpers on top of the Nest API: event loading, quotes, answers and error copy.
 * Amounts in quotes are integer cents; buyers only ever see the API's feeLines and total.
 */
import { useEffect, useState } from "react";
import { api, ApiError, errorMessage, fromCents } from "@/lib/api";
import { eventFromApi } from "@/lib/api/mappers";
import type { CheckoutAnswerInput, EventDto, FeeLineDto, QuoteResultDto } from "@/lib/api/types";
import { getEventAccess, getTrackingRef } from "@/lib/event-access";
import { useNest } from "@/lib/store";
import type { CartLine, CheckoutAnswers, CheckoutQuestion, TicketType } from "@/lib/types";

// ---------------------------------------------------------------- events

/** GET /events/:id (with the tab's unlock token) → store. */
export async function loadEvent(id: string): Promise<EventDto> {
  const dto = await api.events.get(id, getEventAccess(id));
  useNest.getState().upsertEvents([eventFromApi(dto)]);
  return dto;
}

/** Event from the store, refreshed from the API on mount (and whenever `reload` is called). */
export function useApiEvent(id: string | undefined) {
  const event = useNest((s) => (id ? s.events.find((e) => e.id === id) : undefined));
  const [state, setState] = useState<{ key: string; error?: unknown }>({ key: "" });
  const [nonce, setNonce] = useState(0);
  const key = id ? `${id}:${nonce}` : "";
  useEffect(() => {
    if (!id) return;
    let off = false;
    loadEvent(id).then(
      () => !off && setState({ key: `${id}:${nonce}` }),
      (error) => !off && setState({ key: `${id}:${nonce}`, error }),
    );
    return () => {
      off = true;
    };
  }, [id, nonce]);
  return {
    event,
    /** true until the first API answer for this event arrived */
    loading: !!key && state.key !== key,
    error: state.key === key ? state.error : undefined,
    reload: () => setNonce((n) => n + 1),
  };
}

/** Why a ticket type can't be added to the cart (API status), or undefined when it can. */
export function ticketBlockReason(t: TicketType): string | undefined {
  if (t.enabled === false) return "Not available";
  if (t.status === "sold_out" || (t.available != null && t.available <= 0)) return "Sold out";
  if (t.status === "locked") return t.lockReason || "Locked";
  if (t.status === "not_on_sale") {
    const ended = t.endTime && new Date(t.endTime).getTime() < Date.now();
    return ended ? "Sales ended" : "Not on sale yet";
  }
  return undefined;
}

/** Largest quantity of one ticket type a single order may hold. */
export const maxQty = (t: TicketType) => Math.max(0, Math.min(t.maxPerOrder || 99, t.available ?? Infinity));

/** Snap a requested quantity to [minPerOrder, maxPerOrder ∩ available] (or 0). */
export function clampQty(t: TicketType, next: number, prev: number) {
  if (next <= 0) return 0;
  const min = Math.max(1, t.minPerOrder || 1);
  const max = maxQty(t);
  if (max < min) return 0;
  if (next < min) return next > prev ? min : 0;
  return Math.min(next, max);
}

// ---------------------------------------------------------------- quotes

export function fetchQuote(eventId: string, lines: CartLine[], promoCode?: string) {
  return api.orders.quote(
    {
      eventId,
      lines: lines.filter((l) => l.qty > 0).map((l) => ({ ticketTypeId: l.ticketTypeId, qty: l.qty })),
      promoCode: promoCode || undefined,
      trackingRef: getTrackingRef(eventId),
    },
    getEventAccess(eventId),
  );
}

/** POST /orders/quote for the cart, re-run (debounced) whenever the lines or the promo code change. */
export function useQuote(eventId: string | undefined, lines: CartLine[], promoCode?: string | null, enabled = true) {
  const key = enabled && eventId && lines.some((l) => l.qty > 0) ? JSON.stringify([eventId, lines, promoCode ?? ""]) : "";
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<{ key: string; quote?: QuoteResultDto; error?: unknown }>({ key: "" });
  useEffect(() => {
    if (!key) return;
    const [ev, ls, promo] = JSON.parse(key) as [string, CartLine[], string];
    let off = false;
    const t = setTimeout(() => {
      fetchQuote(ev, ls, promo).then(
        (quote) => !off && setState({ key, quote }),
        (error) => !off && setState((s) => ({ key, quote: s.quote, error })),
      );
    }, 200);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [key, nonce]);
  return {
    /** latest quote (kept while a newer one loads) */
    quote: key ? state.quote : undefined,
    error: key && state.key === key ? state.error : undefined,
    loading: !!key && state.key !== key,
    refresh: () => setNonce((n) => n + 1),
  };
}

/** Fee lines a buyer sees: amounts only, tax only when above zero. */
export function visibleFeeLines(q: QuoteResultDto): (FeeLineDto & { display: number })[] {
  return q.feeLines
    .filter((l) => !(l.key === "tax" && l.amount <= 0) && !(l.key === "discount" && l.amount === 0))
    .map((l) => ({ ...l, label: l.key === "tax" && q.taxLabel ? q.taxLabel : l.label, display: fromCents(Math.abs(l.amount)) }));
}

// ---------------------------------------------------------------- checkout answers

/** Answers keep the uploaded file's storage key next to its file name under this key. */
export const fileKeyOf = (questionId: string) => `${questionId}::fileKey`;

/** Store answers → CheckoutAnswerInput[] for POST /orders and /orders/rsvp. */
export function answersToApi(questions: CheckoutQuestion[] | undefined, answers: CheckoutAnswers | undefined): CheckoutAnswerInput[] {
  if (!questions?.length || !answers) return [];
  return questions.flatMap<CheckoutAnswerInput>((q) => {
    const v = answers[q.id];
    if (v == null || (Array.isArray(v) ? v.length === 0 : !v.trim())) return [];
    if (q.type === "text") return [{ questionId: q.id, text: String(v).trim() }];
    if (q.type === "single") return [{ questionId: q.id, values: Array.isArray(v) ? v : [v] }];
    if (q.type === "multi") return [{ questionId: q.id, values: Array.isArray(v) ? v : [v] }];
    const fileKey = answers[fileKeyOf(q.id)];
    if (!fileKey || Array.isArray(fileKey)) return [];
    return [{ questionId: q.id, fileKey, fileName: String(v) }];
  });
}

// ---------------------------------------------------------------- errors

const PROMO_COPY: Record<string, string> = {
  PROMO_INVALID: "This promo code doesn't exist",
  PROMO_EXPIRED: "This promo code has expired",
  PROMO_EXHAUSTED: "This promo code has reached its usage limit",
  PROMO_INACTIVE: "This promo code is paused",
  PROMO_NOT_STARTED: "This promo code isn't active yet",
  PROMO_USER_LIMIT: "You've already used this promo code",
};

export const isPromoError = (e: unknown): e is ApiError => e instanceof ApiError && e.code in PROMO_COPY;

/** Codes that mean the cart itself has to change (quantities, availability, sale window). */
export const CART_ERRORS = new Set(["SOLD_OUT", "QTY_OUT_OF_RANGE", "TICKET_LOCKED", "SALES_ENDED"]);

/** User-facing message for a quote / order error. */
export function checkoutErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code in PROMO_COPY) return PROMO_COPY[e.code];
    if (e.code === "PAYMENTS_UNAVAILABLE") return "Card payments aren't available right now. Please try again later.";
    if (e.code === "IDENTITY_NOT_VERIFIED") return "Verify your email or phone before purchasing.";
    if (e.code === "EVENT_PASSWORD_REQUIRED") return "Unlock this event with its password first.";
    if (e.code === "TERMS_VERSION_CHANGED") return "The event terms changed. Review and accept the current version.";
    if (e.code === "ANSWERS_REQUIRED") return "Please answer the organizer's required questions.";
    if (e.code === "TICKET_LOCKED") return e.message || "One of your tickets isn't available yet.";
  }
  return errorMessage(e);
}
