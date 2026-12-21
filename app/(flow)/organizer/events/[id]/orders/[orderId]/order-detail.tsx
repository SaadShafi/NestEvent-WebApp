"use client";

import { useState } from "react";
import { api, errorMessage, fromCents } from "@/lib/api";
import type { OrderAnswerDto, OrderDto } from "@/lib/api/types";
import { formatEventDate, money } from "@/lib/data";
import type { EventItem, OrderTicket } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { isIssued, opsOrder, scanCodeOf, scanTicket, ticketCount, useLoad } from "../../_lib/event-ops";
import { LoadState, OpsPage, StatusPill, TicketUnitRow } from "../../_lib/ops-ui";

export function OrderDetail({ id, orderId }: { id: string; orderId: string }) {
  // GET /host/orders/:id — lines, buyer, money breakdown, answers, tickets with scan status
  const res = useLoad<OrderDto>(orderId, () => api.orders.hostGet(orderId));
  const number = res.data ? opsOrder(res.data).number : "";
  return (
    <OpsPage id={id} title={number ? `Orders ${number}` : "Orders"} width="xl" asideClassName="md:w-auto!">
      {(event) => <Detail event={event} res={res} />}
    </OpsPage>
  );
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending payment",
  paid: "Paid",
  expired: "Expired",
  cancelled: "Cancelled",
  refund_requested: "Refund requested",
  refunded: "Refunded",
  refund_declined: "Refund declined",
  partially_refunded: "Partly refunded",
};

/** Orders #NG… (Figma): centred holder header, then every ticket in the order with Scanned / Scan. */
function Detail({ event, res }: { event: EventItem; res: ReturnType<typeof useLoad<OrderDto>> }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const raw = res.data;

  if (!raw) {
    if (res.loading) return <LoadState loading />;
    return (
      <EmptyState
        title="Order not found"
        sub={res.error ? errorMessage(res.error) : "This order may have been refunded or removed."}
        action={<Button href={`/organizer/events/${event.id}/orders`}>Back to Orders</Button>}
      />
    );
  }

  const order = opsOrder(raw);
  const qty = ticketCount(order);
  const eventAt = `${event.startDate}T${event.startTime || "00:00"}`;

  const scan = async (t: OrderTicket) => {
    setBusy(t.id);
    try {
      const out = await scanTicket(event.id, scanCodeOf(t));
      if (out.state === "invalid") toast(out.reason, "error");
      else if (out.state === "valid") toast("Ticket checked in", "success");
      else toast("This ticket was already scanned", "error");
      res.reload();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const b = raw.breakdown;
  const feeLines = raw.feeLines ?? [];

  return (
    <div className="mx-auto flex w-full max-w-[596px] flex-col items-center gap-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <Avatar src={order.buyerAvatar} alt={order.buyerName} size={168} className="max-sm:!h-32 max-sm:!w-32" />
        <h2 className="mt-2 text-[26px] font-semibold leading-tight text-text sm:text-[32px]">{order.buyerName}</h2>
        <p className="text-[15px] text-text/90 sm:text-[16px]">
          {qty} {qty === 1 ? "Ticket" : "Tickets"} · {order.number}
        </p>
        <p className="text-[15px] text-text/90 sm:text-[16px]">{formatEventDate(event)}</p>
        <StatusPill
          label={STATUS_LABEL[order.status] ?? order.status}
          tone={order.status === "paid" ? "success" : order.status === "refunded" || order.status === "cancelled" || order.status === "expired" ? "danger" : "primary"}
        />
      </div>
      <ul className="flex w-full flex-col gap-5">
        {order.tickets.map((t) => (
          <TicketUnitRow
            key={t.id}
            name={t.holderName ? `${t.ticketTypeName} · ${t.holderName}` : t.ticketTypeName}
            scannedAt={t.scannedAt}
            eventAt={eventAt}
            refunded={t.status === "refunded" || t.status === "cancelled" || t.status === "void"}
            busy={busy === t.id}
            onScan={isIssued(t) && t.status === "valid" ? () => scan(t) : undefined}
          />
        ))}
      </ul>

      <section className="flex w-full flex-col gap-3 rounded-[26px] bg-surface px-5 py-5 sm:px-6">
        <h3 className="text-[17px] font-bold text-text sm:text-[20px]">Buyer</h3>
        <Line label="Name" value={order.buyerName} />
        {order.buyerEmail && <Line label="Email" value={order.buyerEmail} />}
        {order.buyerPhone && <Line label="Phone" value={order.buyerPhone} />}
        <Line label="Ordered" value={new Date(raw.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })} />
        <Line label="Channel" value={raw.source === "door" ? `Door · ${raw.door?.tender === "card" ? "Card" : "Cash"}` : raw.source === "complimentary" ? "Complimentary" : raw.source === "rsvp" ? "RSVP" : "Online"} />
        {raw.promoCode && <Line label="Promo code" value={raw.promoCode} />}
      </section>

      <section className="flex w-full flex-col gap-3 rounded-[26px] bg-surface px-5 py-5 sm:px-6">
        <h3 className="text-[17px] font-bold text-text sm:text-[20px]">Payment</h3>
        {raw.lines.map((l) => (
          <Line key={l.ticketTypeId} label={`${l.name} × ${l.qty}`} value={money(fromCents(l.lineTotal))} />
        ))}
        {feeLines
          .filter((f) => f.key !== "tickets")
          .map((f) => (
            <Line key={`${f.key}-${f.label}`} label={f.label} value={`${f.key === "discount" ? "-" : ""}${money(fromCents(Math.abs(f.amount)))}`} />
          ))}
        <div className="flex items-center justify-between border-t border-border pt-3">
          <span className="text-[15px] font-semibold text-text">Total</span>
          <span className="text-[17px] font-bold text-text">{money(fromCents(raw.total))}</span>
        </div>
        {raw.refundedAmount > 0 && <Line label="Refunded" value={`-${money(fromCents(raw.refundedAmount))}`} />}
        {b && (
          <>
            {b.platformFeePayer === "organizer" && b.platformFee > 0 && <Line label="Platform fee (you pay)" value={`-${money(fromCents(b.platformFee))}`} />}
            {b.processingFeePayer === "organizer" && b.processingFee > 0 && <Line label="Processing fee (you pay)" value={`-${money(fromCents(b.processingFee))}`} />}
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-semibold text-text">Your earnings</span>
              <span className="text-[17px] font-bold text-success">{money(fromCents(b.organizerNet))}</span>
            </div>
          </>
        )}
      </section>

      {!!raw.answers?.length && (
        <section className="flex w-full flex-col gap-4 rounded-[26px] bg-surface px-5 py-5 sm:px-6">
          <h3 className="text-[17px] font-bold text-text sm:text-[20px]">Checkout answers</h3>
          {raw.answers.map((a) => (
            <Answer key={a.questionId} orderId={raw.id} a={a} />
          ))}
        </section>
      )}
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 text-[14px] sm:text-[15px]">
      <span className="text-muted">{label}</span>
      <span className="min-w-0 break-words text-right text-text">{value}</span>
    </div>
  );
}

/** One checkout answer; file uploads open through a 5-minute signed link. */
function Answer({ orderId, a }: { orderId: string; a: OrderAnswerDto }) {
  const toast = useToast();
  const [opening, setOpening] = useState(false);

  const open = async () => {
    // open the tab synchronously so pop-up blockers allow it, then point it at the signed URL
    const win = window.open("", "_blank");
    setOpening(true);
    try {
      const file = await api.orders.hostAnswerFile(orderId, a.questionId);
      if (win) win.location.href = file.url;
      else window.location.assign(file.url);
    } catch (e) {
      win?.close();
      toast(errorMessage(e), "error");
    } finally {
      setOpening(false);
    }
  };

  const value = a.values?.length ? a.values.join(", ") : a.text;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[14px] font-semibold text-text">{a.question}</span>
      {a.type === "file_upload" ? (
        a.hasFile && !a.filePurged ? (
          <Button size="sm" variant="ghost" className="self-start" loading={opening} onClick={open}>
            {a.fileName || "Open file"}
          </Button>
        ) : (
          <span className="text-sm text-dim">{a.filePurged ? "File deleted after the retention period" : "No file uploaded"}</span>
        )
      ) : (
        <span className="text-sm text-muted">{value || "—"}</span>
      )}
    </div>
  );
}
