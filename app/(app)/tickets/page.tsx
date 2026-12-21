"use client";

import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { eventFromApi, orderFromApi } from "@/lib/api/mappers";
import { useNest } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { PillTabs } from "@/components/ui/form";
import { EmptyState, PageTitle, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

type Tab = "upcoming" | "past";

/** Orders that hold tickets (purchases, RSVPs, complimentary) — unpaid / expired ones are left out. */
const HOLDS_TICKETS = new Set(["paid", "refund_requested", "refund_declined", "partially_refunded", "refunded"]);

export default function TicketsPage() {
  const toast = useToast();
  const signedIn = useNest((s) => !!s.user);
  const hydrated = useNest((s) => s.hydrated);
  const events = useNest((s) => s.events);
  const [tab, setTab] = useState<Tab>("upcoming");
  // order ids per tab, as the API scopes them (GET /orders/me?scope=upcoming|past)
  const [ids, setIds] = useState<Record<Tab, { orderId: string; eventId: string }[]> | null>(null);

  useEffect(() => {
    if (!hydrated || !signedIn) return;
    let off = false;
    (async () => {
      try {
        const [up, past] = await Promise.all([api.orders.mine({ scope: "upcoming", limit: 100 }), api.orders.mine({ scope: "past", limit: 100 })]);
        if (off) return;
        const keep = (list: typeof up.data) => list.filter((o) => HOLDS_TICKETS.has(o.status));
        const all = [...keep(up.data), ...keep(past.data)];
        const st = useNest.getState();
        st.upsertOrders(all.map((o) => orderFromApi(o)));
        setIds({
          upcoming: keep(up.data).map((o) => ({ orderId: o.id, eventId: o.eventId })),
          past: keep(past.data).map((o) => ({ orderId: o.id, eventId: o.eventId })),
        });
        // event cards need the full event
        const known = new Set(useNest.getState().events.map((e) => e.id));
        const missing = [...new Set(all.map((o) => o.eventId))].filter((id) => !known.has(id));
        const loaded = await Promise.allSettled(missing.map((id) => api.events.get(id)));
        if (off) return;
        st.upsertEvents(loaded.flatMap((r) => (r.status === "fulfilled" ? [eventFromApi(r.value)] : [])));
      } catch (e) {
        if (off) return;
        toast(errorMessage(e), "error");
        setIds({ upcoming: [], past: [] });
      }
    })();
    return () => {
      off = true;
    };
  }, [hydrated, signedIn, toast]);

  // One card per event (several orders for the same event share its Ticket Order screen).
  const rows = useMemo(() => {
    const build = (list: { orderId: string; eventId: string }[]) => {
      const seen = new Set<string>();
      return list.flatMap(({ orderId, eventId }) => {
        const event = events.find((e) => e.id === eventId);
        if (!event || seen.has(eventId)) return [];
        seen.add(eventId);
        return [{ key: orderId, event }];
      });
    };
    return { upcoming: build(ids?.upcoming ?? []), past: build(ids?.past ?? []) };
  }, [ids, events]);
  const list = rows[tab];
  const total = rows.upcoming.length + rows.past.length;
  const loading = signedIn && !ids;

  return (
    <div className="flex flex-col gap-7">
      <PageTitle>My Tickets</PageTitle>
      <PillTabs<Tab>
        className="max-w-[560px]"
        tabs={[
          { value: "upcoming", label: "Upcoming" },
          { value: "past", label: "Past" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {loading ? (
        <div className="grid place-items-center py-20">
          <Spinner />
        </div>
      ) : total === 0 ? (
        <EmptyState
          title="You have no tickets yet"
          sub="Find an event you love and grab your ticket. Your orders will show up here."
          action={<Button href="/dashboard">Explore events</Button>}
        />
      ) : list.length === 0 ? (
        <EmptyState
          title={tab === "upcoming" ? "No upcoming tickets" : "No past tickets"}
          sub={tab === "upcoming" ? "Tickets for events that haven't happened yet will appear here." : "Events you have already attended will appear here."}
          action={<Button href="/dashboard">Explore events</Button>}
        />
      ) : (
        <div className="flex flex-wrap gap-6">
          {list.map((r) => (
            <EventCard key={r.key} event={r.event} href={`/events/${r.event.id}`} />
          ))}
        </div>
      )}
    </div>
  );
}
