"use client";

import { useSearchParams } from "next/navigation";
import { api, errorMessage, fromCents } from "@/lib/api";
import type { DoorSaleResultDto, TicketDto } from "@/lib/api/types";
import { money } from "@/lib/data";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { IconCheck } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/primitives";
import { QrActions, QrCanvas } from "@/components/ui/qr-code";
import { readSale, useLoad } from "../../_lib/event-ops";
import { LoadState, OpsPage } from "../../_lib/ops-ui";

/** Figma "Ticket Issued": Ticket Sold Successfully + ticket card with QR, share/print + Sell Another. */
export function TicketIssued({ id }: { id: string }) {
  return (
    <OpsPage id={id} width="md" doorManager>
      {(event) => <Issued event={event} />}
    </OpsPage>
  );
}

interface Sale {
  tender: "cash" | "card";
  total: number;
  tickets: TicketDto[];
}

/** The sale handed over by Sell Ticket (sessionStorage), else the order from GET /host/orders/:id. */
async function loadSale(orderId: string): Promise<Sale> {
  const stashed = readSale<DoorSaleResultDto>(orderId);
  if (stashed?.tickets?.length) {
    return { tender: stashed.order.tender, total: stashed.order.amountCollected ?? stashed.order.total, tickets: stashed.tickets };
  }
  const o = await api.orders.hostGet(orderId);
  return { tender: o.door?.tender ?? "cash", total: o.door?.amountCollected ?? o.total, tickets: o.tickets ?? [] };
}

function Issued({ event }: { event: EventItem }) {
  const orderId = useSearchParams().get("order");
  const sale = useLoad<Sale>(orderId, () => loadSale(orderId!));
  const sellHref = `/organizer/events/${event.id}/door-sales/sell`;

  if (orderId && sale.loading) return <LoadState loading />;
  const order = sale.data;
  if (!order || !order.tickets.length) {
    return <EmptyState title="Sale not found" sub={sale.error ? errorMessage(sale.error) : undefined} action={<Button href={sellHref}>Sell Ticket</Button>} />;
  }

  const first = order.tickets[0];
  const count = order.tickets.length;
  const byType = new Map<string, { name: string; qty: number; amount: number }>();
  for (const t of order.tickets) {
    const row = byType.get(t.ticketTypeId) ?? { name: t.ticketTypeName, qty: 0, amount: 0 };
    row.qty += 1;
    row.amount += t.price;
    byType.set(t.ticketTypeId, row);
  }
  const holder = first.holderName;

  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-6 text-center">
      <span className="grid h-20 w-20 place-items-center rounded-full bg-success/15 text-success">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-success text-white">
          <IconCheck size={26} />
        </span>
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[36px] font-extrabold leading-tight text-text">Ticket Sold Successfully</h1>
        <p className="text-sm text-muted">
          {count} {count === 1 ? "ticket" : "tickets"} · {order.tender === "card" ? "Card" : "Cash"} · {money(fromCents(order.total))}
        </p>
      </div>

      <div className="ticket-notch flex w-full flex-col gap-4 rounded-[28px] bg-surface-2 px-5 pb-6 pt-5 text-left">
        <div className="flex flex-col">
          <span className="text-[12px] text-dim">Event</span>
          <span className="text-[17px] font-semibold text-text">{event.title}</span>
          {holder && <span className="text-sm text-muted">{holder}</span>}
        </div>
        <ul className="flex flex-col gap-1.5">
          {[...byType.entries()].map(([typeId, t]) => (
            <li key={typeId} className="flex items-center justify-between text-sm">
              <span className="text-text">
                {t.name} × {t.qty}
              </span>
              <span className="text-muted">{money(fromCents(t.amount))}</span>
            </li>
          ))}
        </ul>
        {order.tickets.map((t, i) => (
          <div key={t.id} className="flex flex-col gap-4">
            <div className="mx-2 border-t border-dashed border-[#3a3a3a]" />
            <div className="flex flex-col items-center gap-2">
              {count > 1 && (
                <span className="text-xs text-dim">
                  {t.ticketTypeName} · {i + 1} of {count}
                </span>
              )}
              <QrCanvas value={t.qrPayload || t.code} size={160} />
              <p className="font-mono text-[11px] tracking-wider text-dim">{t.code}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="w-full">
        <QrActions
          value={first.qrPayload || first.code}
          title={event.title}
          subtitle={`${count > 1 ? `1 of ${count} · ` : ""}${first.ticketTypeName} · Door sale`}
          fileName="nest-door-ticket.png"
        />
      </div>
      <div className="grid w-full grid-cols-2 gap-3">
        <Button variant="white" href={`/organizer/events/${event.id}/door-sales/dashboard`}>
          Dashboard
        </Button>
        <Button href={sellHref}>Sell Another</Button>
      </div>
    </div>
  );
}
