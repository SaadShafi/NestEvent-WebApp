"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorMessage, isApiError, type Dto } from "@/lib/api";
import { eventFromApi, orderFromApi } from "@/lib/api/mappers";
import { formatEventDate } from "@/lib/data";
import { useNest } from "@/lib/store";
import type { Order } from "@/lib/types";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { IconDoc } from "@/components/ui/icons";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

/** Orders that hold tickets; unpaid / expired / cancelled ones are not listed. */
const HOLDS_TICKETS = new Set(["paid", "refund_requested", "refund_declined", "partially_refunded", "refunded"]);
const REFUND_STATES = new Set(["refund_requested", "refund_declined", "partially_refunded", "refunded"]);
const TICKET_NOTE: Record<string, string> = { used: "Used", refunded: "Refunded", cancelled: "Cancelled", void: "Void" };

/** GET /orders/:id (tickets included) → store; also loads the event when it isn't known yet. */
export async function loadOrder(orderId: string) {
  const dto = await api.orders.get(orderId);
  const st = useNest.getState();
  st.upsertOrders([orderFromApi(dto)]);
  if (!st.events.some((e) => e.id === dto.eventId)) {
    const ev = await api.events.get(dto.eventId).catch(() => null);
    if (ev) useNest.getState().upsertEvents([eventFromApi(ev)]);
  }
  return dto;
}

/** Only paid purchases can ask for a refund (RSVPs, complimentary and door tickets can't). */
export const canRequestRefund = (o: Order) => o.status === "paid" && (o.source ?? "purchase") === "purchase" && o.total > 0;

/** "Ticket Order": every ticket the guest holds for this order's event, each opening its QR ticket. */
export function OrderTickets({ orderId }: { orderId: string }) {
  const order = useNest((s) => s.orders.find((o) => o.id === orderId));
  const event = useNest((s) => (order ? s.events.find((e) => e.id === order.eventId) : undefined));
  const orders = useNest((s) => s.orders);
  const [state, setState] = useState<{ done: boolean; error?: string }>({ done: false });
  // checkout file answers of this order (opened through a 5-minute signed link)
  const [files, setFiles] = useState<{ orderId: string; list: Dto.OrderAnswerDto[] } | null>(null);

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const dto = await loadOrder(orderId);
        if (!off) setFiles({ orderId, list: (dto.answers ?? []).filter((a) => a.type === "file_upload" && (a.hasFile || a.filePurged)) });
        // other orders for the same event: refresh them so their tickets (and QR payloads) are known
        const siblings = useNest.getState().orders.filter((o) => o.eventId === dto.eventId && o.id !== dto.id && HOLDS_TICKETS.has(o.status ?? "paid"));
        await Promise.allSettled(siblings.map((o) => api.orders.get(o.id).then((x) => useNest.getState().upsertOrders([orderFromApi(x)]))));
        if (!off) setState({ done: true });
      } catch (e) {
        if (!off) setState({ done: true, error: errorMessage(e) });
      }
    })();
    return () => {
      off = true;
    };
  }, [orderId]);

  if (!order || !event) {
    return (
      <FlowPage title="Ticket Order" backHref="/tickets" width="sm" stacked>
        {!state.done ? (
          <div className="grid place-items-center py-24">
            <Spinner />
          </div>
        ) : (
          <EmptyState title="Ticket not found" sub={state.error ?? "We couldn't find this order."} action={<Button href="/tickets">My Tickets</Button>} />
        )}
      </FlowPage>
    );
  }

  const eventOrders = orders.filter((o) => o.eventId === event.id && (o.id === order.id || HOLDS_TICKETS.has(o.status ?? "paid")));
  const lines = eventOrders.flatMap((o) => o.tickets.map((t) => ({ order: o, ticket: t })));
  const isPast = event.status === "past" || event.endDate < new Date().toISOString().slice(0, 10);

  return (
    <FlowPage title="Ticket Order" width="sm" stacked>
      <div className="flex flex-col gap-4">
        <p className="px-1 text-sm text-dim">{event.title}</p>
        {lines.map(({ order: o, ticket: t }) => (
          <Link
            key={t.id}
            href={`/tickets/${o.id}/${t.id}`}
            className="group relative flex flex-col gap-2 rounded-[28px] bg-surface-2 px-5 pb-6 pt-5 transition hover:bg-surface-3 sm:px-8 sm:pb-7 sm:pt-6"
          >
            <span className="absolute right-4 top-4 rounded-full bg-accent-gradient px-3.5 py-2 text-[14px] font-semibold text-white shadow-[0_8px_24px_rgba(255,106,0,0.25)] sm:right-6 sm:top-5 sm:px-4 sm:py-2.5 sm:text-[16px]">
              {t.qty} {t.qty === 1 ? "Ticket" : "Tickets"}
            </span>
            <span className="pr-28 text-[20px] font-semibold text-text sm:pr-32 sm:text-[22px]">{t.ticketTypeName}</span>
            <span className="text-[14px] text-muted sm:text-[15px]">
              ${t.unitPrice} · {formatEventDate(event)}
              {t.status && TICKET_NOTE[t.status] ? ` · ${TICKET_NOTE[t.status]}` : ""}
            </span>
            <span className="mt-3 text-[16px] font-semibold text-text group-hover:text-accent">View Tickets</span>
          </Link>
        ))}

        {/* Past events → review; upcoming → refund request / its status (one per paid purchase). */}
        <div className="mt-4 flex flex-col gap-3">
          {isPast ? (
            <Button variant="white" size="lg" block href={`/events/${event.id}/review`}>
              Write a Review
            </Button>
          ) : (
            eventOrders
              .filter((o) => REFUND_STATES.has(o.status ?? "") || canRequestRefund(o))
              .map((o, i, all) => {
                const suffix = all.length > 1 ? ` · ${[...new Set(o.tickets.map((t) => t.ticketTypeName))].join(", ")}` : "";
                return REFUND_STATES.has(o.status ?? "") ? (
                  <Button key={o.id} variant="ghost" size="lg" block href={`/tickets/${o.id}/refund/status`}>
                    Refund Status{suffix}
                  </Button>
                ) : (
                  <Button key={o.id} variant="outline" size="lg" block href={`/tickets/${o.id}/refund`}>
                    Request Refund{suffix}
                  </Button>
                );
              })
          )}
        </div>

        {files && files.orderId === order.id && files.list.length > 0 && <FileAnswers orderId={order.id} answers={files.list} />}
      </div>
    </FlowPage>
  );
}

/** The buyer's own checkout uploads: GET /orders/:id/answers/:questionId/file → signed URL, opened in a new tab. */
function FileAnswers({ orderId, answers }: { orderId: string; answers: Dto.OrderAnswerDto[] }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [purged, setPurged] = useState<string[]>([]);

  const open = async (a: Dto.OrderAnswerDto) => {
    if (busy) return;
    // open the tab synchronously (popup blockers), then point it at the signed link
    const win = window.open("", "_blank");
    setBusy(a.questionId);
    try {
      const f = await api.orders.answerFile(orderId, a.questionId);
      if (win) win.location.href = f.url;
      else window.location.assign(f.url);
    } catch (e) {
      win?.close();
      if (isApiError(e, "FILE_PURGED")) setPurged((p) => [...p, a.questionId]);
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-4 flex flex-col gap-3">
      <p className="px-1 text-[15px] font-semibold text-text">Your uploads</p>
      {answers.map((a) => {
        const gone = a.filePurged || purged.includes(a.questionId);
        return (
          <div key={a.questionId} className="flex items-center gap-4 rounded-[22px] bg-surface-2 px-5 py-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface text-accent">
              <IconDoc size={20} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] font-medium text-text">{a.question}</span>
              <span className="truncate text-[13px] text-muted">{gone ? "Deleted after the retention period" : a.fileName ?? "Uploaded file"}</span>
            </span>
            {!gone && (
              <Button variant="ghost" size="sm" loading={busy === a.questionId} disabled={!!busy && busy !== a.questionId} onClick={() => open(a)}>
                Open
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
