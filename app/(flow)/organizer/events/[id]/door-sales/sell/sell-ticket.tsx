"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { money } from "@/lib/data";
import { orderTotals } from "@/lib/pricing";
import { useNest } from "@/lib/store";
import { soldByTicket } from "@/lib/ticket-rules";
import type { EventItem, TicketType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { GroupCard, TicketRow, ticketBlocks } from "@/components/ui/ticket-picker";
import { useToast } from "@/components/ui/toast";
import { OpsPage, OpsTitle } from "../../_lib/ops-ui";
import { ChoicePills } from "../../../new/_lib/wizard-ui";
import { doorSettings } from "../_shared";

/** Figma "Sell Ticket": pick tickets (group tiers + quantity), Cash / Card, Complete Sale. */
export function SellTicket({ id }: { id: string }) {
  return <OpsPage id={id} width="xl">{(event) => <Sell event={event} />}</OpsPage>;
}

function Sell({ event }: { event: EventItem }) {
  const router = useRouter();
  const toast = useToast();
  const sellAtDoor = useNest((s) => s.sellAtDoor);
  const orders = useNest((s) => s.orders);
  const doorOrders = useNest((s) => s.doorOrders);
  const settings = doorSettings(event);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [payment, setPayment] = useState<"cash" | "card">(settings.payment === "card" ? "card" : "cash");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!settings.enabled) router.replace(`/organizer/events/${event.id}/door-sales`);
  }, [settings.enabled, event.id, router]);

  const sold = useMemo(() => soldByTicket(event.id, [...orders, ...doorOrders]), [event.id, orders, doorOrders]);
  const blocks = useMemo(() => ticketBlocks(event, settings.ticketIds), [event, settings.ticketIds]);
  const lines = event.ticketTypes.map((t) => ({ ticketTypeId: t.id, qty: qty[t.id] ?? 0 })).filter((l) => l.qty > 0);
  const totals = orderTotals(event, lines);
  const reasonFor = (t: TicketType) => ((sold[t.id] ?? 0) >= t.quantity ? "Sold out" : undefined);
  const setMany = (patch: Record<string, number>) => setQty((q) => ({ ...q, ...patch }));

  const complete = () => {
    if (!lines.length) return toast("Pick at least one ticket", "error");
    setBusy(true);
    const order = sellAtDoor(event.id, lines, payment);
    if (!order) {
      setBusy(false);
      return toast("Could not complete the sale", "error");
    }
    router.push(`/organizer/events/${event.id}/door-sales/issued?order=${order.id}`);
  };

  return (
    <div className="flex flex-col gap-8">
      <OpsTitle event={event}>Sell Ticket</OpsTitle>
      {blocks.length === 0 ? (
        <EmptyState title="No tickets to sell" sub="Pick the tickets to sell at the door in Door Sales settings." />
      ) : (
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,460px)_minmax(0,420px)] xl:gap-16">
          <div className="flex flex-col gap-4">
            {blocks.map((b) =>
              b.kind === "group" ? (
                <GroupCard key={b.group.id} group={b.group} tickets={b.tickets} qty={qty} reasonFor={reasonFor} onAdd={setMany} addLabel="Add" />
              ) : (
                <TicketRow key={b.ticket.id} t={b.ticket} value={qty[b.ticket.id] ?? 0} reason={reasonFor(b.ticket)} onChange={(n) => setMany({ [b.ticket.id]: n })} />
              ),
            )}
          </div>

          <div className="overflow-hidden rounded-[28px] bg-surface-2">
            <div className="flex flex-col gap-3 px-5 pb-6 pt-7">
              <h2 className="mb-1 text-[22px] font-semibold text-text">Order Summary</h2>
              <Row label="Quantity" value={String(totals.quantity)} />
              <Row label="Ticket Price" value={money(totals.subtotal)} />
              {totals.fees.map((f) => (
                <Row key={f.name} label={f.name} value={money(f.amount)} />
              ))}
              <Row label="Tax fee" value={money(totals.tax)} />
              <div className="mt-1 flex items-center justify-between">
                <span className="text-[22px] font-semibold text-text">Total</span>
                <span className="text-[22px] font-semibold text-text">{money(totals.total)}</span>
              </div>
              <h3 className="mt-4 text-[17px] font-semibold text-text">Payment Method</h3>
              {settings.payment === "both" ? (
                <ChoicePills
                  value={payment}
                  onChange={setPayment}
                  options={[
                    { value: "cash", label: "Cash" },
                    { value: "card", label: "Card" },
                  ]}
                />
              ) : (
                <p className="rounded-full bg-surface px-5 py-3.5 text-sm text-text">{settings.payment === "card" ? "Card" : "Cash"} only</p>
              )}
            </div>
            <div className="bg-surface px-3 py-3">
              <Button block size="lg" onClick={complete} loading={busy} disabled={!lines.length}>
                Complete Sale
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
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
