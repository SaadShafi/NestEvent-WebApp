"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage, fromCents, type Dto } from "@/lib/api";
import { money } from "@/lib/data";
import { useNest } from "@/lib/store";
import { formatValidity, issuedTicketValidity } from "@/lib/ticket-validity";
import type { OrderTicket } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { IconVerified } from "@/components/ui/icons";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { QrActions, QrCanvas } from "@/components/ui/qr-code";
import { loadOrder } from "../order-tickets";
import { TransferModal } from "./transfer-modal";

function shortCountry(c?: string) {
  if (!c) return "";
  if (/^(usa|united states)/i.test(c)) return "US";
  return c;
}

export function QrTicket({ orderId, ticketId }: { orderId: string; ticketId: string }) {
  const order = useNest((s) => s.orders.find((o) => o.id === orderId));
  const event = useNest((s) => (order ? s.events.find((e) => e.id === order.eventId) : undefined));
  const [state, setState] = useState<{ done: boolean; error?: string; fallback?: OrderTicket; meta?: Pick<Dto.TicketDto, "transferable" | "status" | "ownerId"> }>({ done: false });
  const ticket = order?.tickets.find((t) => t.id === ticketId) ?? state.fallback;
  const meId = useNest((s) => s.user?.id);
  const router = useRouter();
  const [transferOpen, setTransferOpen] = useState(false);

  // fresh order (tickets + signed QR payloads); GET /tickets/:id when the ticket isn't on it (e.g. transferred in)
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const dto = await loadOrder(orderId);
        let fallback: OrderTicket | undefined;
        // GET /tickets/:id also says whether the ticket can be transferred (and who owns it now)
        const inOrder = dto.tickets?.some((t) => t.id === ticketId);
        const full = await api.tickets.get(ticketId).catch((e) => {
          if (!inOrder) throw e;
          return null;
        });
        const meta = full ? { transferable: full.transferable, status: full.status, ownerId: full.ownerId } : undefined;
        if (!inOrder && full) {
          const t = full;
          fallback = {
            id: t.id,
            ticketTypeId: t.ticketTypeId,
            ticketTypeName: t.ticketTypeName,
            qty: 1,
            unitPrice: fromCents(t.price),
            code: t.code,
            qrPayload: t.qrPayload,
            status: t.status,
            holderName: t.holderName,
            validity: t.validity as OrderTicket["validity"],
            scannedAt: t.scannedAt,
          };
        }
        if (!off) setState({ done: true, fallback, meta });
      } catch (e) {
        if (!off) setState({ done: true, error: errorMessage(e) });
      }
    })();
    return () => {
      off = true;
    };
  }, [orderId, ticketId]);

  if (!order || !event || !ticket) {
    return (
      <FlowPage title="Ticket" backHref="/tickets" width="sm" stacked>
        {!state.done ? (
          <div className="grid place-items-center py-24">
            <Spinner />
          </div>
        ) : (
          <EmptyState title="Ticket not found" sub={state.error} action={<Button href="/tickets">My Tickets</Button>} />
        )}
      </FlowPage>
    );
  }

  // the signed QR payload (NEST2|…) is what the door scanner reads; the short code is for humans
  const qrValue = ticket.qrPayload || ticket.code;
  const refunded = ticket.status === "refunded" || order.status === "refunded";
  const cancelled = ticket.status === "cancelled" || ticket.status === "void";
  const used = ticket.status === "used";

  const place = [event.venue, [event.location.city, shortCountry(event.location.country)].filter(Boolean).join(", ")]
    .filter(Boolean)
    .join(", in ");
  const cost = ticket.qty * ticket.unitPrice;
  // Organizer Ticket Validity rules, evaluated by the API (Figma "My Ticket" Valid / Expired)
  const validity = refunded || cancelled ? null : issuedTicketValidity(ticket.validity);
  const dateOnly = !!validity?.dateOnly;
  // same day-level check as Event Details; the API refuses ended events anyway (EVENT_ENDED)
  const ended = event.status === "past" || (!!event.endDate && event.endDate < new Date().toISOString().slice(0, 10));
  const meta = state.meta;
  const canTransfer = !!meta?.transferable && meta.status === "valid" && (!meId || meta.ownerId === meId) && !refunded && !ended;

  return (
    <FlowPage title="Ticket" backHref={`/tickets/${order.id}`} width="sm" stacked>
      {/* ticket centred on the screen */}
      <div className="mx-auto flex w-full max-w-[420px] flex-col gap-4">
        {/* Poster header */}
        <div className="relative h-[215px] overflow-hidden rounded-[28px] bg-surface-2">
          <Image src={event.cover} alt="" fill sizes="420px" className="object-cover" priority />
          <div className="absolute inset-x-3 bottom-3 rounded-[20px] bg-gradient-to-t from-black via-black/80 to-transparent px-4 pb-4 pt-8">
            <span className="mb-2 inline-flex rounded-full bg-accent px-3.5 py-1.5 text-[12px] font-semibold text-white">
              {ticket.qty} {ticket.qty === 1 ? "Ticket" : "Tickets"}
            </span>
            <p className="flex items-center gap-2 text-[22px] font-semibold text-text">
              <span className="line-clamp-1">{event.title}</span>
              <IconVerified size={18} className="shrink-0 text-accent" />
            </p>
          </div>
        </div>

        {/* Ticket body */}
        <div className="ticket-notch relative rounded-[28px] bg-surface-2 px-4 pb-6 pt-5">
          <p className="text-[12px] text-dim">Place</p>
          <p className="mt-1 text-[16px] text-text">{place}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
            <Stat value={String(ticket.qty)} label="Person" />
            <Stat value={ticket.ticketTypeName} label="Class" />
            <Stat value={money(cost).replace(/\.00$/, "")} label="Cost" />
          </div>
          <p className="mt-7 text-center text-[12px] text-dim">Scan this QR Code</p>
          <div className="mx-2 mt-2 border-t border-dashed border-[#3a3a3a]" />
          <div className="mt-4 flex flex-col items-center gap-2">
            <QrCanvas value={qrValue} size={150} />
            <p className="font-mono text-[11px] tracking-wider text-dim">{ticket.code}</p>
          </div>
        </div>

        {validity && (
          <div className="flex flex-col gap-3 rounded-[24px] bg-surface-2 px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[15px] font-semibold text-text">Ticket Validity</span>
              <span
                className={cn(
                  "inline-flex h-7 items-center rounded-full px-3 text-xs font-semibold",
                  validity.state === "valid" && "bg-success/15 text-success",
                  validity.state === "expired" && "bg-danger/15 text-danger",
                  validity.state === "upcoming" && "bg-accent/15 text-accent",
                )}
              >
                {validity.state === "valid" ? "Valid" : validity.state === "expired" ? "Expired" : "Not valid yet"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="flex flex-col">
                <span className="text-xs text-dim">Valid from</span>
                <span className="text-text">{formatValidity(validity.from, dateOnly)}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-xs text-dim">Valid until</span>
                <span className={validity.state === "expired" ? "text-danger" : "text-text"}>{formatValidity(validity.until, dateOnly)}</span>
              </div>
            </div>
            {validity.state === "expired" && <p className="text-sm text-danger">This ticket has expired and is no longer valid for entry.</p>}
          </div>
        )}

        {refunded && (
          <p className="rounded-[20px] bg-[#2a1616] px-5 py-4 text-sm text-danger">This order was refunded and the ticket is no longer valid for entry.</p>
        )}
        {cancelled && !refunded && (
          <p className="rounded-[20px] bg-[#2a1616] px-5 py-4 text-sm text-danger">This ticket was cancelled and is no longer valid for entry.</p>
        )}
        {used && (
          <p className="rounded-[20px] bg-surface-2 px-5 py-4 text-sm text-muted">
            This ticket was scanned at the door
            {ticket.scannedAt ? ` on ${new Date(ticket.scannedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}.
          </p>
        )}

        <div className="mt-6">
          <QrActions
            value={qrValue}
            title={event.title}
            subtitle={`${ticket.qty} × ${ticket.ticketTypeName} · ${event.venue}`}
            fileName={`nest-ticket-${ticket.code}.png`}
          />
          {canTransfer && (
            <Button variant="ghost" size="lg" block className="mt-3" onClick={() => setTransferOpen(true)}>
              Transfer Ticket
            </Button>
          )}
        </div>
        {canTransfer && (
          <TransferModal
            ticketId={ticket.id}
            open={transferOpen}
            onClose={() => setTransferOpen(false)}
            onTransferred={() => {
              setTransferOpen(false);
              // the ticket left my tickets: refresh the order and go back to it
              void loadOrder(orderId).catch(() => {});
              router.replace(`/tickets/${orderId}`);
            }}
          />
        )}
      </div>
    </FlowPage>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[16px] bg-bg px-2 py-4">
      <span className="line-clamp-1 max-w-full text-[18px] text-text sm:text-[22px]">{value}</span>
      <span className="text-[12px] text-dim">{label}</span>
    </div>
  );
}
