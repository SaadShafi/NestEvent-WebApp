import type { CartLine, CheckoutFee, EventItem } from "./types";

export const TAX_RATE = 0.0102;

const round = (n: number) => Math.round(n * 100) / 100;

/** Sub-text shown under a fee row, e.g. "$2.50 per ticket · Entire event". */
export function feeSummary(fee: CheckoutFee, ticketNames: (id: string) => string | undefined) {
  const amount = fee.kind === "percent" ? `${fee.amount}% of ticket price` : `$${fee.amount.toFixed(2)} per ticket`;
  const scope =
    fee.applyTo === "event"
      ? "Entire event"
      : (fee.ticketIds ?? []).map(ticketNames).filter(Boolean).join(", ") || "No tickets selected";
  return `${amount} · ${scope}`;
}

/**
 * Order totals for an event's cart lines: ticket subtotal, promo discount, the organizer's
 * enabled custom checkout fees, tax and total. Fixed fees are charged per ticket;
 * percentage fees on the (discounted) price of the tickets they apply to.
 */
export function orderTotals(event: Pick<EventItem, "ticketTypes" | "fees"> | undefined, lines: CartLine[], discount = 0) {
  const priceOf = (id: string) => event?.ticketTypes.find((t) => t.id === id)?.price ?? 0;
  const quantity = lines.reduce((n, l) => n + l.qty, 0);
  const subtotal = round(lines.reduce((n, l) => n + l.qty * priceOf(l.ticketTypeId), 0));
  const discountAmt = round(subtotal * discount);

  const fees = (event?.fees ?? [])
    .filter((f) => f.enabled)
    .map((f) => {
      const applies = (id: string) => f.applyTo === "event" || (f.ticketIds ?? []).includes(id);
      const scoped = lines.filter((l) => applies(l.ticketTypeId));
      const qty = scoped.reduce((n, l) => n + l.qty, 0);
      const base = scoped.reduce((n, l) => n + l.qty * priceOf(l.ticketTypeId), 0) * (1 - discount);
      const amount = f.kind === "fixed" ? f.amount * qty : (base * f.amount) / 100;
      return { name: f.name, amount: round(amount) };
    })
    .filter((f) => f.amount > 0);

  const feeTotal = round(fees.reduce((n, f) => n + f.amount, 0));
  const tax = round((subtotal - discountAmt) * TAX_RATE);
  const total = round(subtotal - discountAmt + feeTotal + tax);
  return { quantity, subtotal, discountAmt, fees, feeTotal, tax, total };
}
