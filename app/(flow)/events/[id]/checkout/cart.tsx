"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { money } from "@/lib/data";
import { orderTotals } from "@/lib/pricing";
import { useNest } from "@/lib/store";
import { lockReason, soldByTicket } from "@/lib/ticket-rules";
import type { CartLine, TicketType } from "@/lib/types";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { CheckoutSteps } from "@/components/ui/checkout-steps";
import { EmptyState } from "@/components/ui/primitives";
import { GroupCard, TicketRow, ticketBlocks } from "@/components/ui/ticket-picker";
import { useToast } from "@/components/ui/toast";
import { useEventLocked } from "../_components/guest-modals";

export function Cart({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const event = useNest((s) => s.events.find((e) => e.id === id));
  const cart = useNest((s) => s.cart);
  const setCart = useNest((s) => s.setCart);
  const orders = useNest((s) => s.orders);
  const doorOrders = useNest((s) => s.doorOrders);

  const [busy, setBusy] = useState(false);
  const locked = useEventLocked(event);
  // password-protected events must be unlocked on the event page first; RSVP events never use the cart
  useEffect(() => {
    if (event && (locked || event.attendance === "rsvp")) router.replace(`/events/${event.id}`);
  }, [event, locked, router]);

  // the persisted cart is the single source of truth for quantities
  const qty = useMemo<Record<string, number>>(
    () => (cart && cart.eventId === id ? Object.fromEntries(cart.lines.map((l) => [l.ticketTypeId, l.qty])) : {}),
    [cart, id],
  );
  const sold = useMemo(() => soldByTicket(id, [...orders, ...doorOrders]), [id, orders, doorOrders]);

  const lines: CartLine[] = useMemo(
    () => (event?.ticketTypes ?? []).map((t) => ({ ticketTypeId: t.id, qty: qty[t.id] ?? 0 })).filter((l) => l.qty > 0),
    [event, qty],
  );
  const totals = orderTotals(event, lines);

  // visible ticket groups render as one card with their tiers (Figma Cart "VIP Experience")
  const blocks = useMemo(() => (event ? ticketBlocks(event) : []), [event]);

  const reasonFor = (t: TicketType) => {
    if ((sold[t.id] ?? 0) >= t.quantity) return "Sold out";
    return event ? lockReason(event, t.id, sold, qty) : undefined;
  };

  // drop tickets that became locked (e.g. their dependency was removed from the cart)
  useEffect(() => {
    if (!event) return;
    const bad = event.ticketTypes.filter((t) => (qty[t.id] ?? 0) > 0 && reasonFor(t));
    if (bad.length) setCart(event.id, event.ticketTypes.map((x) => ({ ticketTypeId: x.id, qty: bad.includes(x) ? 0 : qty[x.id] ?? 0 })));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check whenever quantities or sales change
  }, [event, qty, sold]);

  if (!event) {
    return (
      <FlowPage title="Cart" backHref="/dashboard" width="md">
        <EmptyState title="Event not found" action={<Button href="/dashboard">Back to Dashboard</Button>} />
      </FlowPage>
    );
  }

  const setMany = (patch: Record<string, number>) => {
    const next = { ...qty, ...patch };
    setCart(
      event.id,
      event.ticketTypes.map((x) => ({ ticketTypeId: x.id, qty: next[x.id] ?? 0 })),
    );
  };

  const hasQuestions = (event.questions ?? []).length > 0;
  const checkout = () => {
    if (totals.quantity === 0) {
      toast("Add at least one ticket to continue", "error");
      return;
    }
    setCart(event.id, lines);
    setBusy(true);
    // Cart → (Additional Information) → Checkout (payment) → Checkout Successfully.
    router.push(hasQuestions ? `/events/${event.id}/checkout/information` : "/checkout");
  };

  return (
    <FlowPage title="Cart" backHref={`/events/${event.id}`} width="full">
      <div className="flex flex-col gap-10">
        <CheckoutSteps current={0} skipInfo={!hasQuestions} />
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,460px)_minmax(0,440px)] xl:gap-24">
          <div className="flex flex-col gap-4">
            {event.ticketTypes.length === 0 && <EmptyState title="No tickets available" sub="This event has no ticket types yet." />}
            {blocks.map((b) =>
              b.kind === "group" ? (
                <GroupCard key={b.group.id} group={b.group} tickets={b.tickets} qty={qty} reasonFor={reasonFor} onAdd={setMany} />
              ) : (
                <TicketRow key={b.ticket.id} t={b.ticket} value={qty[b.ticket.id] ?? 0} reason={reasonFor(b.ticket)} onChange={(n) => setMany({ [b.ticket.id]: n })} />
              ),
            )}
          </div>

          <div className="overflow-hidden rounded-[28px] bg-surface-2">
            <div className="flex flex-col gap-3 px-5 pb-6 pt-7">
              <h2 className="mb-1 text-[22px] font-semibold text-text">Order Summary</h2>
              <Row label="Quantity" value={String(totals.quantity)} />
              <Row label="Tax fee" value={money(totals.tax)} />
              {totals.fees.map((f) => (
                <Row key={f.name} label={f.name} value={money(f.amount)} />
              ))}
              <Row label="Ticket Price" value={money(totals.subtotal)} />
              <div className="mt-1 flex items-center justify-between">
                <span className="text-[22px] font-semibold text-text">Total Payment</span>
                <span className="text-[22px] font-semibold text-text">{money(totals.total)}</span>
              </div>
            </div>
            <div className="bg-surface px-3 py-3">
              <Button block size="lg" onClick={checkout} loading={busy}>
                Checkout
              </Button>
            </div>
          </div>
        </div>
      </div>
    </FlowPage>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-[14px]">
      <span className="text-muted">{label}</span>
      <span className="text-text">{value}</span>
    </div>
  );
}
