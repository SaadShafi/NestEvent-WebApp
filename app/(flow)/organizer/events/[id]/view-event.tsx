"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api, errorMessage, fromCents, isApiError, type Dto } from "@/lib/api";
import { eventFromApi, ticketTypeFromApi, ticketTypeToApi } from "@/lib/api/mappers";
import { money } from "@/lib/data";
import { useNest } from "@/lib/store";
import { eventRole } from "@/lib/team-role";
import type { EventItem, TicketType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { FlowPage } from "@/components/shell/flow-layout";
import { Textarea } from "@/components/ui/form";
import { Modal, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import {
  IconAnalytics,
  IconCalendar,
  IconChevronRight,
  IconClose,
  IconDoc,
  IconEdit,
  IconEyeOff,
  IconLink,
  IconPromo,
  IconTrash,
} from "@/components/ui/icons";
import { openEventInWizard } from "../new/_lib/sync";
import { EventHero, EventOverview, HeroPill } from "../../_components/event-overview";
import { TicketEditorModal } from "../../_components/ticket-editor-modal";
import { useEventOps } from "./_lib/event-ops";
import { IconFlash } from "@/app/(app)/dashboard/_components/dashboard-icons";
import { IconCash, IconGift, IconReceipt, IconScan } from "./_lib/ops-ui";
import { CancellationPanel } from "./_lib/cancellation-panel";

const rowIcon = "grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface text-accent";

/** Navigation row (right chevron) into one of the event's management screens. */
function LinkRow({ href, icon, title, sub, badge }: { href: string; icon: ReactNode; title: string; sub: string; badge?: number }) {
  return (
    <Link href={href} className="flex w-full items-center gap-4 rounded-[28px] bg-surface-2 px-5 py-4 transition hover:bg-surface-3/40">
      <span className={rowIcon}>{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[17px] font-medium text-text">{title}</span>
        <span className="text-sm text-dim">{sub}</span>
      </span>
      {!!badge && (
        <span className="grid h-6 min-w-6 place-items-center rounded-full bg-accent px-2 text-xs font-semibold text-white">{badge}</span>
      )}
      <IconChevronRight size={20} className="shrink-0 text-text" />
    </Link>
  );
}


const PREVIEW_ROWS: { key: keyof Dto.CancellationPreviewDto; label: string; money?: boolean }[] = [
  { key: "affectedOrders", label: "Affected orders" },
  { key: "paidTotal", label: "Paid by guests", money: true },
  { key: "refundableOutstanding", label: "To be refunded", money: true },
  { key: "doorCollected", label: "Collected at the door", money: true },
  { key: "freeRegistrations", label: "Free registrations / RSVPs" },
  { key: "organizerProcessingCost", label: "Processing cost you cover", money: true },
];

/** Refreshes one event from GET /events/:id into the store; resolves "missing" on 403/404. */
async function loadEvent(id: string) {
  const dto = await api.events.get(id);
  useNest.getState().upsertEvents([eventFromApi(dto)]);
  return dto;
}

export function ViewEvent({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const hydrated = useNest((s) => s.hydrated);
  const event = useNest((s) => s.events.find((e) => e.id === id));
  // re-render when GET /organizations/me lands: the role decides between the full and Door Manager view
  useNest((s) => s.myOrgs);
  const { refunds } = useEventOps(event);
  const pendingRefunds = refunds.filter((r) => r.status === "pending").length;

  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [sold, setSold] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState<TicketType | null>(null);
  const [busy, setBusy] = useState<"edit" | "delete" | "unpublish" | "cancel" | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [preview, setPreview] = useState<Dto.CancellationPreviewDto | null>(null);
  const [reason, setReason] = useState("");

  useEffect(() => {
    let alive = true;
    loadEvent(id)
      .then(() => {
        // tickets sold + RSVPs (all channels) for the attendee count
        api.doorSales
          .summary(id)
          .then((s) => alive && setSold((s.total?.tickets ?? 0) + (s.rsvp?.tickets ?? 0)))
          .catch(() => {});
      })
      .catch((e) => {
        if (!alive) return;
        if (isApiError(e) && (e.status === 404 || e.status === 403)) setMissing(true);
        else toast(errorMessage(e), "error");
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id, toast]);

  if (!hydrated || (loading && !event)) {
    return (
      <FlowPage title="Back" backHref="/organizer/events" width="xl">
        <Spinner />
      </FlowPage>
    );
  }
  if (!event || missing) {
    return (
      <FlowPage title="Back" backHref="/organizer/events" width="xl">
        <div className="flex flex-col items-start gap-4">
          <p className="text-lg text-text">This event no longer exists.</p>
          <Button variant="white" href="/organizer/events">
            Back to My Events
          </Button>
        </div>
      </FlowPage>
    );
  }

  // Figma "View Event - Door Manager": event info + Ticket Scanner only
  if (eventRole(event) === "Door Manager") return <DoorManagerView event={event} />;

  const status = event.apiStatus ?? (event.status === "draft" ? "draft" : "published");
  const isDraft = status === "draft";
  const canUnpublish = status === "published" || status === "pending_review";
  const canCancel = status === "published" || status === "pending_review" || status === "suspended";
  const shown = { ...event, guests: Math.max(event.guests, sold ?? 0) };

  const onEdit = async () => {
    setBusy("edit");
    try {
      await openEventInWizard(event.id);
      router.push("/organizer/events/new/details");
    } catch (e) {
      toast(errorMessage(e), "error");
      setBusy(null);
    }
  };

  const openCancel = async () => {
    setBusy("cancel");
    try {
      setPreview(await api.events.cancellationPreview(event.id));
      setReason("");
      setCancelOpen(true);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  /** DELETE /events/:id works for empty drafts only; anything with orders has to be cancelled. */
  const onDelete = async () => {
    setBusy("delete");
    try {
      await api.events.remove(event.id);
      useNest.setState((s) => ({ events: s.events.filter((e) => e.id !== event.id) }));
      setConfirmDelete(false);
      toast("Event deleted", "success");
      router.push("/organizer/events");
    } catch (e) {
      setBusy(null);
      setConfirmDelete(false);
      if (isApiError(e, "EVENT_NOT_DELETABLE") || isApiError(e, "EVENT_HAS_ORDERS")) {
        toast("This event has orders, so it can't be deleted. Cancel it instead.", "error");
        if (canCancel) void openCancel();
      } else toast(errorMessage(e), "error");
    }
  };

  const onUnpublish = async () => {
    setBusy("unpublish");
    try {
      const ev = await api.events.unpublish(event.id);
      useNest.getState().upsertEvents([eventFromApi(ev)]);
      toast(status === "pending_review" ? "Review request withdrawn" : "Event moved back to drafts", "success");
    } catch (e) {
      toast(isApiError(e, "HAS_SALES") ? "This event already has sales or RSVPs. Cancel it instead." : errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const onCancel = async () => {
    setBusy("cancel");
    try {
      const ev = await api.events.cancel(event.id, { reason: reason.trim() || undefined, confirm: true });
      useNest.getState().upsertEvents([eventFromApi(ev)]);
      setCancelOpen(false);
      const st = await api.events.cancellationStatus(event.id).catch(() => null);
      toast(
        st && st.total > 0
          ? `Event cancelled. ${st.total} refund${st.total === 1 ? "" : "s"} ${st.status === "settled" ? "settled" : "in progress"}.`
          : "Event cancelled",
        "success",
      );
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  /** PATCH /events/:id/ticket-types/:ttId (works for drafts and published events). */
  const saveTicket = async (t: TicketType) => {
    const full = ticketTypeToApi(t, event.timezone);
    try {
      const res = await api.events.updateTicketType(event.id, t.id, {
        name: full.name,
        price: full.price,
        quantity: full.quantity,
        minPerOrder: full.minPerOrder,
        maxPerOrder: full.maxPerOrder,
        ageRestriction: full.ageRestriction,
      });
      const next = ticketTypeFromApi(res, event.timezone);
      useNest.getState().upsertEvents([{ ...event, ticketTypes: event.ticketTypes.map((x) => (x.id === t.id ? next : x)) }]);
      setEditing(null);
      toast("Ticket type updated", "success");
      void loadEvent(event.id).catch(() => {});
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  return (
    <FlowPage title="Back" backHref="/organizer/events" width="xl">
      <div className="flex flex-col gap-10">
        <EventHero
          cover={event.cover}
          poster={event.flyer ?? event.cover}
          actions={
            <>
              {status !== "cancelled" && status !== "completed" && (
                <HeroPill onClick={() => void onEdit()} icon={busy === "edit" ? <Spinner className="h-3 w-3" /> : <IconEdit size={13} />}>
                  Edit
                </HeroPill>
              )}
              {canUnpublish && (
                <HeroPill onClick={() => void onUnpublish()} icon={busy === "unpublish" ? <Spinner className="h-3 w-3" /> : <IconEyeOff size={13} />}>
                  {status === "pending_review" ? "Withdraw" : "Unpublish"}
                </HeroPill>
              )}
              {isDraft && (
                <HeroPill onClick={() => setConfirmDelete(true)} tone="danger" icon={<IconTrash size={13} />}>
                  Delete
                </HeroPill>
              )}
              {canCancel && (
                <HeroPill onClick={() => void openCancel()} tone="danger" icon={busy === "cancel" ? <Spinner className="h-3 w-3" /> : <IconClose size={11} />}>
                  Cancel
                </HeroPill>
              )}
            </>
          }
          cta={
            <Button variant="white" href={`/organizer/events/${event.id}/attendees`} className="min-w-[160px]">
              Attendees
            </Button>
          }
        />

        {status === "pending_review" && (
          <p className="rounded-[20px] bg-accent/10 px-5 py-3 text-sm text-muted">This event is in review. It goes live as soon as it is approved.</p>
        )}
        {status === "cancelled" && <p className="rounded-[20px] bg-danger/10 px-5 py-3 text-sm text-danger">This event was cancelled.</p>}
        {status === "cancelled" && <CancellationPanel eventId={event.id} />}

        <EventOverview
          event={shown}
          detailsLabel="Event Details"
          onEditTicket={status === "cancelled" ? undefined : (t) => setEditing(t)}
          rightExtra={
            <div className="flex flex-col gap-4">
              <Button
                variant="outline"
                size="lg"
                block
                href={`/organizer/events/${event.id}/complimentary`}
                icon={<IconGift size={20} />}
              >
                Send Complimentary Tickets
              </Button>

              <LinkRow
                href={`/organizer/events/${event.id}/analytics`}
                icon={<IconAnalytics size={22} />}
                title="View Analytics"
                sub="Revenue, Tickets Sold, Page Visits"
              />

              <LinkRow
                href={`/organizer/events/${event.id}/tracking-links`}
                icon={<IconLink size={22} />}
                title="Tracking Links"
                sub="Track clicks, sales & revenue"
              />
              <LinkRow
                href={`/organizer/events/${event.id}/promo`}
                icon={<IconPromo size={22} />}
                title="Promo Code"
                sub="Manage discounts and performance"
              />
              <LinkRow
                href={`/organizer/events/${event.id}/door-sales${event.doorSales?.enabled ? "/dashboard" : ""}`}
                icon={<IconCash size={22} />}
                title="Door Sales (In-Person)"
                sub={event.doorSales?.enabled ? "Sell tickets at the venue · On" : "Sell tickets at the venue"}
              />
              <LinkRow
                href={`/organizer/events/${event.id}/terms`}
                icon={<IconDoc size={22} />}
                title="Event Terms"
                sub={event.terms ? `Shown at checkout · v${event.terms.version}` : "Shown at checkout"}
              />
              <LinkRow
                href={`/organizer/events/${event.id}/validity`}
                icon={<IconCalendar size={22} />}
                title="Ticket Validity"
                sub={event.validity?.enabled ? `${event.validity.rules.length} rule${event.validity.rules.length === 1 ? "" : "s"} · On` : "Set when tickets can be used"}
              />
              <LinkRow
                href={`/organizer/marketing/boost/new?event=${event.id}`}
                icon={<IconFlash size={22} />}
                title="Boost Event"
                sub={event.boosted ? "Boosted · boost again" : "Paid discovery priority"}
              />
              <LinkRow
                href={`/organizer/events/${event.id}/scan`}
                icon={<IconScan size={22} />}
                title="Scan Tickets"
                sub="Check in attendees at the door"
              />
              <LinkRow
                href={`/organizer/events/${event.id}/orders`}
                icon={<IconReceipt size={22} />}
                title="Orders"
                sub="View ticket orders"
              />
              <LinkRow
                href={`/organizer/events/${event.id}/refunds`}
                icon={<IconCash size={22} />}
                title="Refund Requests"
                sub="Approve or decline"
                badge={pendingRefunds}
              />
            </div>
          }
        />
      </div>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete event?">
        <p className="text-sm text-muted">
          This will permanently remove <span className="font-semibold text-text">{event.title}</span> and all of its ticket types.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void onDelete()} loading={busy === "delete"} icon={<IconTrash size={16} />}>
            Delete Event
          </Button>
        </div>
      </Modal>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel event?">
        <p className="text-sm text-muted">
          Sales and scanning stop for <span className="font-semibold text-text">{event.title}</span> and every paid order is refunded.
        </p>
        {preview && (
          <dl className="mt-4 flex flex-col gap-2 rounded-[20px] bg-surface px-4 py-3 text-sm">
            {PREVIEW_ROWS.map((r) => (
              <div key={r.key} className="flex justify-between gap-4">
                <dt className="text-muted">{r.label}</dt>
                <dd className="text-text">{r.money ? money(fromCents(Number(preview[r.key]) || 0)) : Number(preview[r.key]) || 0}</dd>
              </div>
            ))}
          </dl>
        )}
        <Textarea className="mt-4" value={reason} onChange={(e) => setReason(e.target.value)} max={500} placeholder="Reason shown to guests (optional)" />
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setCancelOpen(false)}>
            Keep event
          </Button>
          <Button variant="danger" onClick={() => void onCancel()} loading={busy === "cancel"} icon={<IconClose size={14} />}>
            Cancel Event
          </Button>
        </div>
      </Modal>

      <TicketEditorModal
        ticket={editing}
        onClose={() => setEditing(null)}
        onSave={saveTicket}
      />
    </FlowPage>
  );
}

function DoorManagerView({ event }: { event: EventItem }) {
  return (
    <FlowPage title="Back" backHref="/organizer/events" width="xl">
      <div className="flex flex-col gap-10">
        <EventHero
          cover={event.cover}
          poster={event.flyer ?? event.cover}
          cta={
            <Button variant="white" href={`/organizer/events/${event.id}/attendees`} className="min-w-[160px]">
              Attendees
            </Button>
          }
        />
        <EventOverview
          event={event}
          detailsLabel="Event Details"
          hideTickets
          rightExtra={
            <div className="flex flex-col gap-3">
              <Button variant="white" size="lg" block href={`/organizer/events/${event.id}/scan`} icon={<IconScan size={20} />}>
                Ticket Scanner
              </Button>
              <p className="text-center text-xs text-dim">You are a Door Manager for {event.organizerName}: guest list and ticket scanning only.</p>
            </div>
          }
        />
      </div>
    </FlowPage>
  );
}
