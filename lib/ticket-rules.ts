import type { EventItem, Order } from "./types";

/** Tickets sold per ticket type for one event (online orders + door sales). */
export function soldByTicket(eventId: string, orders: Order[]) {
  const sold: Record<string, number> = {};
  for (const o of orders) {
    if (o.eventId !== eventId) continue;
    for (const t of o.tickets) sold[t.ticketTypeId] = (sold[t.ticketTypeId] ?? 0) + t.qty;
  }
  return sold;
}

/**
 * Why a ticket type can't be bought yet (Conditional Ticket Rules), or undefined when it's on sale.
 * "Sells out": the dependency's quantity is fully sold. "Can't buy limit": the guest already has the
 * dependency's max-per-order in their cart.
 */
export function lockReason(
  event: Pick<EventItem, "ticketTypes" | "ticketRules">,
  ticketId: string,
  sold: Record<string, number>,
  inCart: Record<string, number> = {},
) {
  const rule = event.ticketRules?.find((r) => r.enabled && r.ticketId === ticketId);
  if (!rule) return undefined;
  const dep = event.ticketTypes.find((t) => t.id === rule.dependsOnId);
  if (!dep) return undefined;
  if (rule.condition === "sells-out") return (sold[dep.id] ?? 0) >= dep.quantity ? undefined : `Available after ${dep.name} sells out`;
  return (inCart[dep.id] ?? 0) >= dep.maxPerOrder ? undefined : `Unlocks when you add the max ${dep.maxPerOrder} ${dep.name}`;
}
