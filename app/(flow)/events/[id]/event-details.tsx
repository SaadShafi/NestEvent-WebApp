"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, errorMessage, isApiError, type Dto } from "@/lib/api";
import { orderFromApi } from "@/lib/api/mappers";
import { formatLongDate, formatTime12 } from "@/lib/data";
import { rememberNext } from "@/lib/auth-next";
import { clearEventAccess, getEventAccess, getTrackingRef, setTrackingRef } from "@/lib/event-access";
import { ingestEvents } from "@/lib/event-sync";
import { useNest } from "@/lib/store";
import type { EventItem, Order } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { IconCalendarSolid, IconCheckCircle, IconChevronRight, IconClose, IconDoc, IconPin } from "@/components/ui/icons";
import { MapView } from "@/components/ui/map-view";
import { Avatar, AvatarGroup, EmptyState, Rating, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { EventReviews } from "./_components/event-reviews";
import { CancelRsvpModal, ConfirmRsvpModal, PasswordGateModal, useEventLocked } from "./_components/guest-modals";
import { InviteResponse } from "./_components/invite-response";

type Panel = "location" | "time" | "info" | null;
type LoadStatus = "ready" | "locked" | "notfound" | "error";

/** Events whose page view was already recorded in this tab (POST /events/:id/view once per visit). */
const viewed = new Set<string>();
const LIVE_ORDER = new Set(["paid", "refund_requested", "partially_refunded", "refund_declined"]);

/** Ticketed / RSVP places are gone: every sellable ticket type is sold out. */
function isSoldOut(event: EventItem) {
  const sellable = event.ticketTypes.filter((t) => !t.hidden && t.enabled !== false);
  return sellable.length > 0 && sellable.every((t) => t.status === "sold_out" || (t.available != null && t.available <= 0));
}

/** GET /events/:id (with this tab's unlock token), the guest's orders for it, and its attendees. */
function useEventData(id: string, refCode: string | undefined) {
  const toast = useToast();
  const signedIn = useNest((s) => !!s.user);
  const [tick, setTick] = useState(0);
  const key = `${id}|${tick}|${signedIn ? 1 : 0}`;
  const [load, setLoad] = useState<{ key: string; status: LoadStatus; message?: string; code?: string; invite?: boolean } | null>(null);
  const [attendees, setAttendees] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    if (refCode) setTrackingRef(id, refCode);
    const access = getEventAccess(id);
    api.events
      .get(id, access)
      .then((dto) => {
        if (!live) return;
        ingestEvents([dto]);
        // E6: open invite to an invite-only event (viewer.invited is also true for org members and ticket holders)
        const invite = dto.visibility === "invite_only" && !!dto.viewer?.invited && !dto.viewer?.hasTicket;
        setLoad({ key, status: "ready", invite });
        if (!viewed.has(id)) {
          viewed.add(id);
          const ref = getTrackingRef(id);
          api.events.view(id, { source: ref ? "tracking_link" : "direct", ref }).catch(() => viewed.delete(id));
        }
      })
      .catch((e) => {
        if (!live) return;
        if (isApiError(e, "EVENT_PASSWORD_REQUIRED") || isApiError(e, "WRONG_EVENT_PASSWORD")) {
          if (access) clearEventAccess(id);
          setLoad({ key, status: "locked" });
        } else if (isApiError(e) && (e.status === 404 || e.status === 403 || e.code === "EVENT_NOT_FOUND")) {
          setLoad({ key, status: "notfound", message: e.status === 403 ? e.message : undefined, code: e.code });
        } else {
          toast(errorMessage(e), "error");
          setLoad({ key, status: "error" });
        }
      });
    if (signedIn) {
      // the guest's tickets / RSVP for this event ("Ticket Order", "You're going", Cancel RSVP)
      api.orders
        .mine({ scope: "all", limit: 100 })
        .then((r) => live && useNest.getState().upsertOrders(r.data.map((o) => orderFromApi(o))))
        .catch(() => {});
      api.tickets
        .attendees(id, { limit: 5 })
        .then((r) => {
          if (!live) return;
          const list = r.attendees ?? r.data ?? [];
          setAttendees(list.map((u) => (u.avatarType === "video" ? u.avatarPoster ?? u.avatar : u.avatar)).filter((a): a is string => !!a));
        })
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [id, key, refCode, signedIn, toast]);

  return {
    status: load && load.key === key ? load.status : "loading",
    message: load?.message,
    code: load && load.key === key ? load.code : undefined,
    invite: !!(load && load.key === key && load.invite),
    attendees,
    reload: () => setTick((t) => t + 1),
  };
}

/** Waitlist entry for a sold-out event (GET /events/:id/waitlist/me; null when not on it). */
function useWaitlist(eventId: string, enabled: boolean) {
  const [entry, setEntry] = useState<Dto.WaitlistEntryDto | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    api.waitlist
      .me(eventId)
      .then((e) => live && setEntry(e.status === "waiting" || e.status === "offered" ? e : null))
      .catch(() => live && setEntry(null));
    return () => {
      live = false;
    };
  }, [eventId, enabled]);
  return [enabled ? entry : null, setEntry] as const;
}

function shortCountry(c?: string) {
  if (!c) return "";
  if (/^(usa|united states)/i.test(c)) return "US";
  if (/^(united kingdom)/i.test(c)) return "UK";
  return c;
}

export function EventDetails({ id, refCode }: { id: string; refCode?: string }) {
  const toast = useToast();
  const event = useNest((s) => s.events.find((e) => e.id === id));
  const orders = useNest((s) => s.orders);
  // Guests who already bought tickets get "Ticket Order" instead of Buy (Figma: My Tickets → Event Details).
  const order = useMemo(
    () => orders.find((o) => o.eventId === id && o.source !== "rsvp" && (!o.status || LIVE_ORDER.has(o.status))),
    [orders, id],
  );
  const rsvp: Order | undefined = useMemo(() => orders.find((o) => o.eventId === id && o.source === "rsvp" && o.status === "paid"), [orders, id]);
  const [more, setMore] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [mapOpen, setMapOpen] = useState(true);
  const [rsvpOpen, setRsvpOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const locked = useEventLocked(event);
  const signedIn = useNest((s) => !!s.user);
  const router = useRouter();
  const { status, message, code, invite, attendees, reload } = useEventData(id, refCode);
  const isMember = useNest((s) => !!event && s.myOrgs.some((o) => o.id === event.organizationId));
  const soldOut = !!event && isSoldOut(event);
  const [waitEntry, setWaitEntry] = useWaitlist(id, signedIn && soldOut && !order && !rsvp);
  const [waitBusy, setWaitBusy] = useState(false);

  const waitlistAction = async (action: "join" | "leave" | "decline") => {
    setWaitBusy(true);
    try {
      if (action === "join") {
        setWaitEntry(await api.waitlist.join(id));
        toast("You're on the waitlist. We'll let you know when a place opens up.", "success");
      } else {
        await (action === "leave" ? api.waitlist.leave(id) : api.waitlist.decline(id));
        setWaitEntry(null);
        toast(action === "leave" ? "You left the waitlist" : "Offer declined", "success");
      }
    } catch (e) {
      if (isApiError(e, "ALREADY_ON_WAITLIST")) setWaitEntry(await api.waitlist.me(id).catch(() => null));
      else if (isApiError(e, "NOT_ON_WAITLIST")) setWaitEntry(null);
      else toast(errorMessage(e), "error");
    } finally {
      setWaitBusy(false);
    }
  };

  if (status === "locked" && !event) {
    // password-protected event the API won't describe until it is unlocked
    return (
      <FlowPage title="Event Details" width="xl" requireAuth={false}>
        <PasswordGateModal eventId={id} onUnlocked={reload} />
        <div className="h-[280px] w-full rounded-[28px] bg-surface-2 blur-md" aria-hidden />
      </FlowPage>
    );
  }

  if (!event || status === "notfound") {
    return (
      <FlowPage title="Event Details" backHref="/dashboard" width="md" requireAuth={false}>
        {status === "loading" ? (
          <div className="grid place-items-center py-24">
            <Spinner />
          </div>
        ) : (
          <EmptyState
            title={code === "INVITE_REQUIRED" ? "Invite only" : "Event not found"}
            sub={
              code === "INVITE_REQUIRED" && !signedIn
                ? "This event is invite-only. Sign in with the account your invite was sent to."
                : message ?? "This event may have been removed or the link is wrong."
            }
            action={
              code === "INVITE_REQUIRED" && !signedIn ? (
                <Button
                  onClick={() => {
                    rememberNext(`/events/${id}`);
                    router.push("/auth/role");
                  }}
                >
                  Sign in
                </Button>
              ) : (
                <Button href="/dashboard">Back to Dashboard</Button>
              )
            }
          />
        )}
      </FlowPage>
    );
  }

  const short = event.description.length > 150 && !more ? event.description.slice(0, 150).trimEnd() : event.description;
  const cityLine = [event.location.city, shortCountry(event.location.country)].filter(Boolean).join(", ") || event.location.address;
  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));
  const isPast = event.status === "past" || event.endDate < new Date().toISOString().slice(0, 10);

  return (
    <FlowPage title="Event Details" width="xl" requireAuth={false}>
      {(locked || status === "locked") && <PasswordGateModal eventId={event.id} onUnlocked={reload} />}
      <ConfirmRsvpModal event={event} open={rsvpOpen} onClose={() => setRsvpOpen(false)} />
      <CancelRsvpModal order={rsvp} open={cancelOpen} onClose={() => setCancelOpen(false)} />
      <div className={cn("flex flex-col gap-10", (locked || status === "locked") && "pointer-events-none select-none blur-md")} aria-hidden={locked || status === "locked" || undefined}>
        {/* Hero */}
        <div className="relative h-[280px] w-full overflow-hidden rounded-[28px] bg-surface-2">
          <Image src={event.cover} alt="" fill sizes="1200px" className="scale-110 object-cover blur-2xl" aria-hidden />
          <div className="absolute inset-0 bg-black/20" />
          <div className="absolute inset-0 grid place-items-center">
            <span className="relative h-[220px] w-[155px] overflow-hidden rounded-[8px] shadow-2xl">
              <Image src={event.cover} alt={event.title} fill sizes="155px" className="object-cover" priority />
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
          {/* Left */}
          <div className="flex flex-col gap-7">
            <div className="flex flex-col gap-1">
              <p className="text-[15px] text-dim">{event.subtitle ?? event.category}</p>
              <h1 className="text-[32px] font-semibold leading-tight text-text">{event.title}</h1>
              {event.tagline && <p className="text-[18px] text-muted">{event.tagline}</p>}
            </div>

            <div className="flex items-center gap-4">
              <Avatar src={event.organizerLogo} size={56} alt={event.organizerName} />
              <div className="flex flex-col">
                <span className="text-[20px] font-semibold text-text">{event.organizerName}</span>
                <Link href={`/events/${event.id}/reviews`} className="self-start hover:opacity-80" title="Rating & Reviews">
                  <Rating value={event.organizerRating ?? 0} count={event.organizerRatingCount} />
                </Link>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <h2 className="text-[20px] font-semibold text-text">Description</h2>
              <p className="max-w-[460px] text-[16px] leading-relaxed text-muted">
                {short}
                {event.description.length > 150 && (
                  <>
                    {!more && "… "}
                    <button type="button" onClick={() => setMore((v) => !v)} className="text-accent hover:underline">
                      {more ? " Read Less" : "Read More.."}
                    </button>
                  </>
                )}
              </p>
            </div>

            {invite && !isMember && !order && !rsvp && !isPast && <InviteResponse eventId={event.id} />}

            {order ? (
              <div className="mt-2 flex flex-wrap items-center gap-4">
                <Button href={`/tickets/${order.id}`} variant="white" size="lg" className="min-w-[200px] flex-1 sm:flex-none">
                  Ticket Order
                </Button>
                {isPast ? (
                  <Button href={`/events/${event.id}/review`} size="lg" className="flex-1 sm:flex-none">
                    Write a Review
                  </Button>
                ) : (
                  <Button href={`/events/${event.id}/checkout`} variant="ghost" size="lg" className="flex-1 sm:flex-none">
                    Buy More
                  </Button>
                )}
              </div>
            ) : event.attendance === "rsvp" && rsvp ? (
              <div className="mt-2 flex flex-wrap items-center gap-8">
                <div className="flex items-center gap-3">
                  <IconCheckCircle size={28} className="text-success" />
                  <div className="flex flex-col">
                    <span className="text-[13px] text-dim">RSVP Confirmed</span>
                    <span className="text-[22px] font-medium text-text">You&apos;re going</span>
                  </div>
                </div>
                {isPast ? (
                  <Button href={`/events/${event.id}/review`} size="lg" className="min-w-[200px]">
                    Write a Review
                  </Button>
                ) : (
                  <Button variant="outline" size="lg" className="min-w-[200px]" onClick={() => setCancelOpen(true)}>
                    Cancel RSVP
                  </Button>
                )}
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-8">
                <div className="flex flex-col">
                  <span className="text-[13px] text-dim">Price</span>
                  <span className="text-[22px] font-medium text-text">
                    {event.attendance === "rsvp" && !event.price ? (
                      "Free"
                    ) : (
                      <>
                        $ {event.price.toFixed(2)}
                        <span className="text-[14px] text-muted">/Person</span>
                      </>
                    )}
                  </span>
                </div>
                {isPast ? (
                  <Button size="lg" className="min-w-[200px]" disabled>
                    Event Ended
                  </Button>
                ) : !signedIn ? (
                  // Anonymous Browse: sign in first, then come back to this event
                  <Button
                    size="lg"
                    className="min-w-[200px]"
                    onClick={() => {
                      rememberNext(`/events/${event.id}`);
                      router.push("/auth/role");
                    }}
                  >
                    {event.attendance === "rsvp" ? "Sign in to RSVP" : "Sign in to Buy"}
                  </Button>
                ) : soldOut && waitEntry?.status === "offered" ? (
                  // a place opened up for this guest: buy / RSVP within the offer window, or decline it
                  <div className="flex flex-wrap items-center gap-3">
                    {event.attendance === "rsvp" ? (
                      <Button size="lg" className="min-w-[200px]" onClick={() => setRsvpOpen(true)}>
                        RSVP
                      </Button>
                    ) : (
                      <Button href={`/events/${event.id}/checkout`} size="lg" className="min-w-[200px]">
                        Buy Ticket
                      </Button>
                    )}
                    <Button variant="outline" size="lg" loading={waitBusy} onClick={() => waitlistAction("decline")}>
                      Decline Offer
                    </Button>
                  </div>
                ) : soldOut && waitEntry ? (
                  <div className="flex flex-col gap-1.5">
                    <Button variant="outline" size="lg" className="min-w-[200px]" loading={waitBusy} onClick={() => waitlistAction("leave")}>
                      Leave Waitlist
                    </Button>
                    <span className="text-center text-[13px] text-dim">You&apos;re #{waitEntry.position} on the waitlist</span>
                  </div>
                ) : soldOut ? (
                  <Button size="lg" className="min-w-[200px]" loading={waitBusy} onClick={() => waitlistAction("join")}>
                    Join Waitlist
                  </Button>
                ) : event.attendance === "rsvp" ? (
                  <Button size="lg" className="min-w-[200px]" onClick={() => setRsvpOpen(true)}>
                    RSVP
                  </Button>
                ) : (
                  <Button href={`/events/${event.id}/checkout`} size="lg" className="min-w-[200px]">
                    Buy Ticket
                  </Button>
                )}
              </div>
            )}

            {isPast && <EventReviews eventId={event.id} canReview={!!order || !!rsvp} />}
          </div>

          {/* Right */}
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-3">
              <h2 className="text-[20px] font-semibold text-text">Attendees</h2>
              <div className="flex items-center gap-4">
                <AvatarGroup srcs={attendees} size={36} />
                <span className="text-[16px] text-muted">{event.guests}+ Guestlist</span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <InfoRow
                icon={<IconPin size={22} />}
                top={cityLine}
                bottom={event.venue || event.location.address}
                open={panel === "location"}
                onClick={() => toggle("location")}
              >
                <p className="text-sm text-muted">{event.location.address}</p>
                {event.location.zipcode && <p className="text-xs text-dim">Zip {event.location.zipcode}</p>}
              </InfoRow>
              <InfoRow
                icon={<IconCalendarSolid size={22} />}
                top={`${formatTime12(event.startTime)} - ${formatLongDate(event.startDate)}`}
                bottom={`${formatTime12(event.startTime)} – ${formatTime12(event.endTime)}`}
                open={panel === "time"}
                onClick={() => toggle("time")}
              >
                <p className="text-sm text-muted">
                  Starts {formatLongDate(event.startDate)} at {formatTime12(event.startTime)}
                </p>
                <p className="text-sm text-muted">
                  Ends {formatLongDate(event.endDate)} at {formatTime12(event.endTime)}
                </p>
              </InfoRow>
              <InfoRow
                icon={<IconDoc size={22} />}
                top="Event Information"
                bottom="FAQs · Rules · Dress code · Parking"
                open={panel === "info"}
                onClick={() => toggle("info")}
              >
                <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 text-sm">
                  {[
                    ["FAQs", event.faqs],
                    ["Rules", event.rules],
                    ["Dress code", event.dressCode],
                    ["Parking", event.parking],
                  ].map(([k, v]) => (
                    <FragmentRow key={k} k={k!} v={v} />
                  ))}
                </dl>
              </InfoRow>
            </div>

            <div className="flex flex-col gap-4">
              <h2 className="text-[20px] font-semibold text-text">Location</h2>
              <div className="flex items-center justify-between gap-3 px-2">
                <span className="flex items-center gap-3 text-[15px] text-text">
                  <IconPin size={20} className="shrink-0 text-accent" />
                  {event.location.address || event.venue}
                </span>
                <button
                  type="button"
                  onClick={() => setMapOpen((v) => !v)}
                  className={cn(
                    "grid h-6 w-6 shrink-0 place-items-center rounded-full text-white transition",
                    mapOpen ? "bg-accent hover:brightness-110" : "bg-surface-3 hover:bg-accent",
                  )}
                  aria-label={mapOpen ? "Hide map" : "Show map"}
                  title={mapOpen ? "Hide map" : "Show map"}
                >
                  {mapOpen ? <IconClose size={12} /> : <IconPin size={12} />}
                </button>
              </div>
              {mapOpen && <MapView lat={event.location.lat} lng={event.location.lng} address={event.location.address || [event.venue, event.location.city, event.location.country].filter(Boolean).join(", ")} label={event.venue} className="h-[180px]" />}
            </div>
          </div>
        </div>
      </div>
    </FlowPage>
  );
}

function FragmentRow({ k, v }: { k: string; v?: string }) {
  return (
    <>
      <dt className="text-dim">{k}</dt>
      <dd className="text-muted">{v || "Not specified"}</dd>
    </>
  );
}

function InfoRow({
  icon,
  top,
  bottom,
  open,
  onClick,
  children,
}: {
  icon: React.ReactNode;
  top: string;
  bottom: string;
  open: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <button type="button" onClick={onClick} className="flex items-center gap-4 rounded-[20px] px-2 py-3 text-left transition hover:bg-surface-2" aria-expanded={open}>
        <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-surface text-accent">{icon}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] text-dim">{top}</span>
          <span className="text-[17px] font-medium text-text">{bottom}</span>
        </span>
        <IconChevronRight size={20} className={cn("shrink-0 text-text transition-transform", open && "rotate-90")} />
      </button>
      {open && <div className="animate-fade-in ml-[68px] flex flex-col gap-1 rounded-[18px] bg-surface-2 px-4 py-3">{children}</div>}
    </div>
  );
}
