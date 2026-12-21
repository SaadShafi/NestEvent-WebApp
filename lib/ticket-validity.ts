import type { EventItem, ValidityRule } from "./types";

export type ValidityState = "valid" | "expired" | "upcoming";

export interface TicketValidity {
  state: ValidityState;
  from?: Date;
  until?: Date;
  rule: ValidityRule;
}

const parse = (v?: string, endOfDay = false) => {
  if (!v) return undefined;
  const d = new Date(v.length <= 10 ? `${v}T${endOfDay ? "23:59:59" : "00:00:00"}` : v);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

/** Window a rule allows; "duration" counts from the purchase time. */
export function validityWindow(rule: ValidityRule, purchasedAt?: string) {
  if (rule.type === "duration") {
    const from = parse(purchasedAt) ?? undefined;
    const until = from && rule.hours ? new Date(from.getTime() + rule.hours * 3600_000) : undefined;
    return { from, until };
  }
  return { from: parse(rule.from), until: parse(rule.until, rule.type === "date") };
}

/**
 * Ticket Validity (organizer rules) for one ticket: null when validity is off or the ticket type
 * has no rule, otherwise whether it is valid right now.
 */
export function ticketValidity(
  event: Pick<EventItem, "validity"> | undefined,
  ticketTypeId: string,
  purchasedAt?: string,
  now = new Date(),
): TicketValidity | null {
  if (!event?.validity?.enabled) return null;
  const rule = event.validity.rules.find((r) => r.ticketId === ticketTypeId);
  if (!rule) return null;
  const { from, until } = validityWindow(rule, purchasedAt);
  const state: ValidityState = until && now > until ? "expired" : from && now < from ? "upcoming" : "valid";
  return { state, from, until, rule };
}

/** "Aug 29, 2026 · 8:00 PM" (or just the date for date-only rules). */
export function formatValidity(d: Date | undefined, dateOnly = false) {
  if (!d) return "—";
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return dateOnly ? date : `${date} · ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

export const VALIDITY_TYPE_LABEL: Record<ValidityRule["type"], string> = {
  datetime: "Date & Time",
  date: "Date Only",
  duration: "Duration (After Purchase)",
};

/**
 * Validity of an issued ticket as the API reports it (`ticket.validity.display` with validFrom / validUntil).
 * null when the event has no validity rule for the ticket.
 */
export function issuedTicketValidity(
  v: { display?: ValidityState; validFrom?: string; validUntil?: string } | undefined,
): { state: ValidityState; from?: Date; until?: Date; dateOnly: boolean } | null {
  if (!v?.display) return null;
  const from = parse(v.validFrom);
  const until = parse(v.validUntil);
  // date-only windows come back as whole days (midnight → 23:59)
  const dateOnly = !!from && !!until && from.getHours() === 0 && from.getMinutes() === 0 && until.getHours() === 23 && until.getMinutes() === 59;
  return { state: v.display, from, until, dateOnly };
}
