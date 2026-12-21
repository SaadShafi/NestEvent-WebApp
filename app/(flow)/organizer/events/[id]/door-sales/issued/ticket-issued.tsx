"use client";

import { useSearchParams } from "next/navigation";
import { money } from "@/lib/data";
import { useNest } from "@/lib/store";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { IconCheck } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/primitives";
import { QrActions, QrCanvas } from "@/components/ui/qr-code";
import { OpsPage } from "../../_lib/ops-ui";

/** Figma "Ticket Issued": Ticket Sold Successfully + ticket card with QR, share/print + Sell Another. */
export function TicketIssued({ id }: { id: string }) {
  return <OpsPage id={id} width="md">{(event) => <Issued event={event} />}</OpsPage>;
}

function Issued({ event }: { event: EventItem }) {
  const orderId = useSearchParams().get("order");
  const order = useNest((s) => s.doorOrders.find((o) => o.id === orderId));
  const sellHref = `/organizer/events/${event.id}/door-sales/sell`;

  if (!order) {
    return <EmptyState title="Sale not found" action={<Button href={sellHref}>Sell Ticket</Button>} />;
  }

  const first = order.tickets[0];
  const count = order.tickets.reduce((n, t) => n + t.qty, 0);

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
          {count} {count === 1 ? "ticket" : "tickets"} · {order.payment === "card" ? "Card" : "Cash"} · {money(order.total)}
        </p>
      </div>

      <div className="ticket-notch flex w-full flex-col gap-4 rounded-[28px] bg-surface-2 px-5 pb-6 pt-5 text-left">
        <div className="flex flex-col">
          <span className="text-[12px] text-dim">Event</span>
          <span className="text-[17px] font-semibold text-text">{event.title}</span>
        </div>
        <ul className="flex flex-col gap-1.5">
          {order.tickets.map((t) => (
            <li key={t.id} className="flex items-center justify-between text-sm">
              <span className="text-text">
                {t.ticketTypeName} × {t.qty}
              </span>
              <span className="text-muted">{money(t.qty * t.unitPrice)}</span>
            </li>
          ))}
        </ul>
        <div className="mx-2 border-t border-dashed border-[#3a3a3a]" />
        <div className="flex flex-col items-center gap-2">
          <QrCanvas value={first.code} size={160} />
          <p className="font-mono text-[11px] tracking-wider text-dim">{first.code}</p>
        </div>
      </div>

      <div className="w-full">
        <QrActions value={first.code} title={event.title} subtitle={`${count} × ${first.ticketTypeName} · Door sale`} fileName="nest-door-ticket.png" />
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
