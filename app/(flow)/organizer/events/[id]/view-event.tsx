"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useNest } from "@/lib/store";
import { eventRole } from "@/lib/team-role";
import type { EventItem, TicketType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { FlowPage } from "@/components/shell/flow-layout";
import { Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import {
  IconAnalytics,
  IconCalendar,
  IconChevronRight,
  IconEdit,
  IconLink,
  IconPromo,
  IconTrash,
} from "@/components/ui/icons";
import { EventHero, EventOverview, HeroPill } from "../../_components/event-overview";
import { TicketEditorModal } from "../../_components/ticket-editor-modal";
import { useEventOps } from "./_lib/event-ops";
import { IconFlash } from "@/app/(app)/dashboard/_components/dashboard-icons";
import { IconCash, IconGift, IconReceipt, IconScan } from "./_lib/ops-ui";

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


export function ViewEvent({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const hydrated = useNest((s) => s.hydrated);
  const event = useNest((s) => s.events.find((e) => e.id === id));
  const setDraft = useNest((s) => s.setDraft);
  const deleteEvent = useNest((s) => s.deleteEvent);
  const updateEvent = useNest((s) => s.updateEvent);
  const organizations = useNest((s) => s.organizations);
  const user = useNest((s) => s.user);
  const { refunds } = useEventOps(event);
  const pendingRefunds = refunds.filter((r) => r.status === "pending").length;

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState<TicketType | null>(null);

  if (!hydrated) {
    return (
      <FlowPage title="Back" backHref="/organizer/events" width="xl">
        <p className="text-dim">Loading…</p>
      </FlowPage>
    );
  }
  if (!event) {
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
  if (eventRole(event, organizations, user) === "Door Manager") return <DoorManagerView event={event} />;

  const onEdit = () => {
    setDraft({ ...event, step: 1 });
    router.push("/organizer/events/new/details");
  };
  const onDelete = () => {
    deleteEvent(event.id);
    setConfirmDelete(false);
    toast("Event deleted", "success");
    router.push("/organizer/events");
  };

  return (
    <FlowPage title="Back" backHref="/organizer/events" width="xl">
      <div className="flex flex-col gap-10">
        <EventHero
          cover={event.cover}
          poster={event.flyer ?? event.cover}
          actions={
            <>
              <HeroPill onClick={onEdit} icon={<IconEdit size={13} />}>
                Edit
              </HeroPill>
              <HeroPill onClick={() => setConfirmDelete(true)} tone="danger" icon={<IconTrash size={13} />}>
                Delete
              </HeroPill>
            </>
          }
          cta={
            <Button variant="white" href={`/organizer/events/${event.id}/attendees`} className="min-w-[160px]">
              Attendees
            </Button>
          }
        />

        <EventOverview
          event={event}
          detailsLabel="Event Details"
          onEditTicket={(t) => setEditing(t)}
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
          <Button variant="danger" onClick={onDelete} icon={<IconTrash size={16} />}>
            Delete Event
          </Button>
        </div>
      </Modal>

      <TicketEditorModal
        ticket={editing}
        onClose={() => setEditing(null)}
        onSave={(t) => {
          updateEvent(event.id, {
            ticketTypes: event.ticketTypes.map((x) => (x.id === t.id ? t : x)),
            price: event.ticketTypes[0]?.id === t.id ? t.price : event.price,
          });
          setEditing(null);
          toast("Ticket type updated", "success");
        }}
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
