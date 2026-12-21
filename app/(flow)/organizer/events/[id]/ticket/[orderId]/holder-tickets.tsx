"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { TicketDto } from "@/lib/api/types";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { opsOrder, readScan, scanTicket, useLoad } from "../../_lib/event-ops";
import { LoadState, OpsPage, TicketUnitRow } from "../../_lib/ops-ui";

export function HolderTickets({ id, orderId }: { id: string; orderId: string }) {
  return <OpsPage id={id} title="Ticket" width="md" doorManager>{(event) => <Holder event={event} orderId={orderId} />}</OpsPage>;
}

interface HolderData {
  name: string;
  avatar?: string;
  /** ticket checked in by the scan that opened this screen (can be undone) */
  justScanned?: string;
  tickets: Pick<TicketDto, "id" | "ticketTypeName" | "qrPayload" | "code" | "status" | "scannedAt">[];
}

const looksLikeId = (s: string) => /^[a-f0-9]{24}$/i.test(s);

/**
 * Holder tickets: the order from GET /host/orders/:id when the user may read it (owner / Event Manager),
 * otherwise the last scan result (holder + ticket + holderTickets) — Door Managers only reach the scanner.
 */
async function loadHolder(orderId: string): Promise<HolderData> {
  const scan = readScan(orderId);
  let name = "";
  let avatar: string | undefined;
  const tickets = new Map<string, HolderData["tickets"][number]>();

  try {
    const raw = await api.orders.hostGet(orderId);
    const o = opsOrder(raw);
    name = o.buyerName;
    avatar = o.buyerAvatar;
    for (const t of raw.tickets ?? []) tickets.set(t.id, t);
  } catch (e) {
    if (!scan?.ticket) throw e;
  }

  if (scan?.ticket) {
    const h = scan.holder ?? {};
    name = (typeof h.name === "string" && h.name) || scan.ticket.holderName || name || "Guest";
    avatar = (typeof h.avatar === "string" ? h.avatar : undefined) ?? avatar;
    if (!tickets.has(scan.ticket.id)) tickets.set(scan.ticket.id, scan.ticket);
    // other tickets the same holder has for this event
    const others = (scan.holderTickets ?? []).filter((t) => looksLikeId(t) && !tickets.has(t));
    const fetched = await Promise.all(others.map((t) => api.tickets.get(t).catch(() => null)));
    for (const t of fetched) if (t) tickets.set(t.id, t);
  }
  return { name: name || "Guest", avatar, tickets: [...tickets.values()], justScanned: scan?.result === "valid" ? scan.ticket?.id : undefined };
}

/** Ticket (Figma, after scanning a guest): holder header and every ticket they hold for this event. */
function Holder({ event, orderId }: { event: EventItem; orderId: string }) {
  const toast = useToast();
  const res = useLoad<HolderData>(orderId, () => loadHolder(orderId));
  const [busy, setBusy] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const data = res.data;

  if (!data) {
    if (res.loading) return <LoadState loading />;
    return (
      <EmptyState
        title="Ticket not found"
        sub={res.error ? errorMessage(res.error) : "This ticket may have been refunded or removed."}
        action={<Button href={`/organizer/events/${event.id}/scan`}>Back to Scan</Button>}
      />
    );
  }

  const eventAt = `${event.startDate}T${event.startTime || "00:00"}`;
  const scan = async (t: HolderData["tickets"][number]) => {
    setBusy(t.id);
    try {
      const out = await scanTicket(event.id, t.qrPayload || t.code);
      if (out.state === "invalid") toast(out.reason, "error");
      else if (out.state === "valid") toast("Ticket checked in", "success");
      else toast("This ticket was already scanned", "error");
      if (out.state !== "invalid") {
        res.setData((d) => d && { ...d, tickets: d.tickets.map((x) => (x.id === out.ticket.id ? { ...x, status: out.ticket.status, scannedAt: out.ticket.scannedAt ?? out.scannedAt } : x)) });
      }
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  // POST /events/:id/scan/undo/:ticketId — revalidates a ticket checked in by mistake
  const undoTicket = data.tickets.find((t) => t.id === data.justScanned && t.scannedAt);
  const undo = async () => {
    if (!undoTicket) return;
    setUndoing(true);
    try {
      const t = await api.tickets.undoScan(event.id, undoTicket.id);
      res.setData((d) => d && { ...d, justScanned: undefined, tickets: d.tickets.map((x) => (x.id === t.id ? { ...x, status: t.status, scannedAt: t.scannedAt } : x)) });
      toast("Check-in undone", "info");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setUndoing(false);
    }
  };

  return (
    <div className="flex w-full max-w-[518px] flex-col gap-5">
      <div className="mb-1 flex items-center gap-5">
        <Avatar src={data.avatar} alt={data.name} size={90} className="max-sm:!h-[72px] max-sm:!w-[72px]" />
        <h2 className="max-w-[260px] text-[24px] font-semibold leading-tight text-text sm:text-[32px]">{data.name}</h2>
      </div>
      <ul className="flex flex-col gap-5">
        {data.tickets.map((t) => (
          <TicketUnitRow
            key={t.id}
            name={t.ticketTypeName}
            scannedAt={t.scannedAt}
            eventAt={eventAt}
            refunded={t.status === "refunded" || t.status === "cancelled" || t.status === "void"}
            busy={busy === t.id}
            onScan={t.status === "valid" && !t.scannedAt ? () => scan(t) : undefined}
          />
        ))}
      </ul>
      {undoTicket && (
        <Button variant="ghost" size="sm" className="self-center" loading={undoing} onClick={undo}>
          Undo check-in
        </Button>
      )}
    </div>
  );
}
