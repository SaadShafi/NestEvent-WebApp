"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { money } from "@/lib/data";
import { checkoutErrorMessage, clampQty, maxQty, ticketBlockReason, useApiEvent, useQuote, visibleFeeLines } from "@/lib/checkout";
import { useNest } from "@/lib/store";
import type { CartLine, TicketType } from "@/lib/types";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { CheckoutSteps } from "@/components/ui/checkout-steps";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { GroupCard, TicketRow, ticketBlocks } from "@/components/ui/ticket-picker";
import { useToast } from "@/components/ui/toast";
import { useEventLocked } from "../_components/guest-modals";

export function Cart({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const { event, loading, error } = useApiEvent(id);
  const cart = useNest((s) => s.cart);
  const setCart = useNest((s) => s.setCart);
  const signedIn = useNest((s) => !!s.user);

  const [busy, setBusy] = useState(false);
  // password-protected events must be unlocked on the event page first; RSVP events never use the cart
  const legacyLocked = useEventLocked(event);
  const locked = legacyLocked || (event?.visibility === "password" && event.unlocked === false);
  useEffect(() => {
    if (event && !loading && (locked || event.attendance === "rsvp")) router.replace(`/events/${event.id}`);
  }, [event, loading, locked, router]);

  // the persisted cart is the single source of truth for quantities
  const qty = useMemo<Record<string, number>>(
    () => (cart && cart.eventId === id ? Object.fromEntries(cart.lines.map((l) => [l.ticketTypeId, l.qty])) : {}),
    [cart, id],
  );

  // ticket types a guest can see (hidden ones only come back with an access code); show the all-in price
  const ticketTypes = useMemo<TicketType[]>(
    () =>
      (event?.ticketTypes ?? [])
        .filter((t) => !t.hidden && t.enabled !== false)
        .map((t) => ({ ...t, price: t.allInPrice ?? t.price, maxPerOrder: maxQty(t) || t.maxPerOrder })),
    [event],
  );
  const shown = useMemo(() => (event ? { ...event, ticketTypes } : undefined), [event, ticketTypes]);

  const lines: CartLine[] = useMemo(
    () => ticketTypes.map((t) => ({ ticketTypeId: t.id, qty: qty[t.id] ?? 0 })).filter((l) => l.qty > 0),
    [ticketTypes, qty],
  );
  const quantity = lines.reduce((n, l) => n + l.qty, 0);
  const { quote, error: quoteError, loading: quoting } = useQuote(event?.id, lines, null, signedIn);

  // visible ticket groups render as one card with their tiers (Figma Cart "VIP Experience")
  const blocks = useMemo(() => (shown ? ticketBlocks(shown) : []), [shown]);

  const reasonFor = (t: TicketType) => ticketBlockReason(t);

  // drop tickets that became unavailable since they were added (sold out, locked, sales ended…)
  useEffect(() => {
    if (!event || loading) return;
    const known = new Map(ticketTypes.map((t) => [t.id, t]));
    const stale = Object.entries(qty).filter(([tid, n]) => n > 0 && (!known.has(tid) || ticketBlockReason(known.get(tid)!)));
    if (stale.length) setCart(event.id, ticketTypes.map((x) => ({ ticketTypeId: x.id, qty: ticketBlockReason(x) ? 0 : clampQty(x, qty[x.id] ?? 0, 0) })));
  }, [event, loading, ticketTypes, qty, setCart]);

  if (!event) {
    return (
      <FlowPage title="Cart" backHref="/dashboard" width="md">
        {loading ? (
          <div className="grid place-items-center py-24">
            <Spinner />
          </div>
        ) : (
          <EmptyState
            title="Event not found"
            sub={error ? checkoutErrorMessage(error) : undefined}
            action={<Button href="/dashboard">Back to Dashboard</Button>}
          />
        )}
      </FlowPage>
    );
  }

  const setMany = (patch: Record<string, number>) => {
    const next: Record<string, number> = { ...qty };
    for (const [tid, n] of Object.entries(patch)) {
      const t = ticketTypes.find((x) => x.id === tid);
      next[tid] = t ? clampQty(t, n, qty[tid] ?? 0) : 0;
    }
    setCart(
      event.id,
      ticketTypes.map((x) => ({ ticketTypeId: x.id, qty: next[x.id] ?? 0 })),
    );
  };

  const hasQuestions = (event.questions ?? []).length > 0;
  const checkout = () => {
    if (quantity === 0) {
      toast("Add at least one ticket to continue", "error");
      return;
    }
    if (quoteError) {
      toast(checkoutErrorMessage(quoteError), "error");
      return;
    }
    setCart(event.id, lines);
    setBusy(true);
    // Cart → (Additional Information) → Checkout (payment) → Checkout Successfully.
    router.push(hasQuestions ? `/events/${event.id}/checkout/information` : "/checkout");
  };

  // signed-out visitors see the advertised all-in prices until the API can quote their cart
  const allIn = lines.reduce((n, l) => n + l.qty * (ticketTypes.find((t) => t.id === l.ticketTypeId)?.price ?? 0), 0);
  const total = quote && quantity > 0 ? quote.total / 100 : quantity > 0 ? allIn : 0;

  return (
    <FlowPage title="Cart" backHref={`/events/${event.id}`} width="full">
      <div className="flex flex-col gap-10">
        <CheckoutSteps current={0} skipInfo={!hasQuestions} />
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,460px)_minmax(0,440px)] xl:gap-24">
          <div className="flex flex-col gap-4">
            {ticketTypes.length === 0 && <EmptyState title="No tickets available" sub="This event has no ticket types yet." />}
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
              <Row label="Quantity" value={String(quantity)} />
              {quote && quantity > 0 &&
                visibleFeeLines(quote).map((f) => (
                  <Row key={`${f.key}-${f.label}`} label={f.label} value={f.key === "discount" ? `-${money(f.display)}` : money(f.display)} />
                ))}
              {quoteError && quantity > 0 ? <p className="text-xs text-danger">{checkoutErrorMessage(quoteError)}</p> : null}
              <div className="mt-1 flex items-center justify-between">
                <span className="text-[22px] font-semibold text-text">Total Payment</span>
                <span className="flex items-center gap-2 text-[22px] font-semibold text-text">
                  {quoting && <Spinner className="h-4 w-4" />}
                  {money(total)}
                </span>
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
