"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, deviceId, errorMessage, fromCents, isApiError, newIdempotencyKey } from "@/lib/api";
import type { DoorQuoteResultDto } from "@/lib/api/types";
import { money } from "@/lib/data";
import type { EventItem, TicketType } from "@/lib/types";
import { isEmail } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { GroupCard, TicketRow, ticketBlocks } from "@/components/ui/ticket-picker";
import { useToast } from "@/components/ui/toast";
import { stashSale, useLoad } from "../../_lib/event-ops";
import { OpsPage, OpsTitle, type OpsContext } from "../../_lib/ops-ui";
import { ChoicePills } from "../../../new/_lib/wizard-ui";
import { doorSettings } from "../_shared";

/** Figma "Sell Ticket": pick tickets (group tiers + quantity), Cash / Card, Complete Sale. */
export function SellTicket({ id }: { id: string }) {
  // members with canSellAtDoor may sell; the server answers DOOR_SALES_NOT_ALLOWED otherwise
  return (
    <OpsPage id={id} width="xl" doorManager>
      {(event, ctx) => <Sell event={event} ctx={ctx} />}
    </OpsPage>
  );
}

function Sell({ event, ctx }: { event: EventItem; ctx: OpsContext }) {
  const router = useRouter();
  const toast = useToast();
  const settings = doorSettings(event);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [payment, setPayment] = useState<"cash" | "card">(settings.payment === "card" ? "card" : "cash");
  const [buyer, setBuyer] = useState({ name: "", email: "", phone: "" });
  const [receipt, setReceipt] = useState("");
  const [errors, setErrors] = useState<{ receipt?: string; email?: string }>({});
  const [busy, setBusy] = useState(false);
  // the same key is re-sent when retrying the same sale after a network error
  const keyRef = useRef<{ sig: string; key: string } | null>(null);

  useEffect(() => {
    if (!settings.enabled) router.replace(`/organizer/events/${event.id}/door-sales`);
  }, [settings.enabled, event.id, router]);

  const blocks = useMemo(() => ticketBlocks(event, settings.ticketIds), [event, settings.ticketIds]);
  const lines = useMemo(
    () => event.ticketTypes.map((t) => ({ ticketTypeId: t.id, qty: qty[t.id] ?? 0 })).filter((l) => l.qty > 0),
    [event.ticketTypes, qty],
  );
  const linesKey = lines.map((l) => `${l.ticketTypeId}:${l.qty}`).join(",");
  const reasonFor = (t: TicketType) => (t.status === "sold_out" || (t.available != null && t.available <= 0) ? "Sold out" : undefined);
  const setMany = (patch: Record<string, number>) => setQty((q) => ({ ...q, ...patch }));

  // POST /events/:id/door-sales/quote — face value + enabled custom charges (no platform fee / tax)
  const quote = useLoad<DoorQuoteResultDto>(linesKey ? `${event.id}:${linesKey}` : null, () => api.doorSales.quote(event.id, lines));
  const q = linesKey ? quote.data : undefined;
  const quantity = lines.reduce((n, l) => n + l.qty, 0);

  const complete = async () => {
    if (!lines.length) return toast("Pick at least one ticket", "error");
    if (!q) return toast(quote.error ? errorMessage(quote.error) : "Getting the price, try again in a moment", "error");
    const next: typeof errors = {};
    if (payment === "card" && !receipt.trim()) next.receipt = "Enter the card terminal receipt reference";
    if (buyer.email.trim() && !isEmail(buyer.email.trim())) next.email = "Enter a valid email address";
    setErrors(next);
    if (Object.keys(next).length) return;

    const body = {
      lines,
      tender: payment,
      amountCollected: q.total,
      receiptReference: payment === "card" ? receipt.trim() : undefined,
      buyer: {
        name: buyer.name.trim() || undefined,
        email: buyer.email.trim() || undefined,
        phone: buyer.phone.trim() || undefined,
      },
      deviceId: deviceId(),
    };
    const sig = JSON.stringify(body);
    if (keyRef.current?.sig !== sig) keyRef.current = { sig, key: newIdempotencyKey() };

    setBusy(true);
    try {
      // POST /events/:id/door-sales (Idempotency-Key)
      const res = await api.doorSales.sell(event.id, body, keyRef.current.key);
      keyRef.current = null;
      stashSale(res.order.id, res);
      if (res.replayed) toast("This sale was already recorded", "info");
      router.push(`/organizer/events/${event.id}/door-sales/issued?order=${res.order.id}`);
    } catch (e) {
      setBusy(false);
      if (isApiError(e)) keyRef.current = null; // the server answered: a new attempt is a new sale
      if (isApiError(e, "RECEIPT_REQUIRED")) setErrors({ receipt: "Enter the card terminal receipt reference" });
      else if (isApiError(e, "AMOUNT_MISMATCH")) {
        quote.reload();
        toast("The price changed. Check the new total and collect that amount.", "error");
      } else if (isApiError(e, "SOLD_OUT")) {
        ctx.reload();
        toast(errorMessage(e, "Not enough tickets left"), "error");
      } else if (isApiError(e, "DOOR_SALES_DISABLED")) {
        toast("Door sales are turned off for this event", "error");
        ctx.reload();
      } else if (isApiError(e, "DOOR_SALES_NOT_ALLOWED")) toast("You're not allowed to sell tickets at the door for this organization", "error");
      else toast(errorMessage(e), "error");
    }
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
              <Row label="Quantity" value={String(quantity)} />
              <Row label="Ticket Price" value={q ? money(fromCents(q.subtotal)) : linesKey && quote.loading ? "…" : money(0)} />
              {!!q?.customFeesTotal && <Row label="Additional charges" value={money(fromCents(q.customFeesTotal))} />}
              <div className="mt-1 flex items-center justify-between">
                <span className="text-[22px] font-semibold text-text">Total</span>
                <span className="flex items-center gap-2 text-[22px] font-semibold text-text">
                  {linesKey && quote.loading && <Spinner className="h-4 w-4" />}
                  {money(fromCents(q?.total ?? 0))}
                </span>
              </div>
              {linesKey && quote.error && !quote.loading ? <p className="text-sm text-danger">{errorMessage(quote.error)}</p> : null}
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
              {payment === "card" && (
                <Field label="Card receipt reference" error={errors.receipt}>
                  <Input value={receipt} onChange={(e) => setReceipt(e.target.value)} placeholder="From the card terminal receipt" maxLength={80} invalid={!!errors.receipt} />
                </Field>
              )}
              <h3 className="mt-4 text-[17px] font-semibold text-text">Buyer (optional)</h3>
              <Input value={buyer.name} onChange={(e) => setBuyer((b) => ({ ...b, name: e.target.value }))} placeholder="Name on the tickets" maxLength={80} aria-label="Buyer name" />
              <Field error={errors.email}>
                <Input
                  type="email"
                  value={buyer.email}
                  onChange={(e) => setBuyer((b) => ({ ...b, email: e.target.value }))}
                  placeholder="Email (sends the tickets to their Nest account)"
                  aria-label="Buyer email"
                  invalid={!!errors.email}
                />
              </Field>
              <Input type="tel" value={buyer.phone} onChange={(e) => setBuyer((b) => ({ ...b, phone: e.target.value }))} placeholder="Phone" aria-label="Buyer phone" />
            </div>
            <div className="bg-surface px-3 py-3">
              <Button block size="lg" onClick={complete} loading={busy} disabled={!lines.length || !q}>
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
