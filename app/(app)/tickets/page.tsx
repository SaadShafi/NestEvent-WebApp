"use client";

import { useMemo, useState } from "react";
import { useNest } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { PillTabs } from "@/components/ui/form";
import { EmptyState, PageTitle } from "@/components/ui/primitives";

type Tab = "upcoming" | "past";

export default function TicketsPage() {
  const orders = useNest((s) => s.orders);
  const events = useNest((s) => s.events);
  const rsvps = useNest((s) => s.rsvps);
  const [tab, setTab] = useState<Tab>("upcoming");

  const today = new Date().toISOString().slice(0, 10);
  // One card per event (several orders for the same event share its Ticket Order screen).
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return orders
      .map((o) => ({ order: o, event: events.find((e) => e.id === o.eventId) }))
      .filter((r): r is { order: (typeof orders)[number]; event: NonNullable<(typeof events)[number]> } => {
        if (!r.event || seen.has(r.event.id)) return false;
        seen.add(r.event.id);
        return true;
      })
      .map((r) => ({ key: r.order.id, event: r.event }))
      .concat(
        // RSVP'd events sit next to purchased ones
        rsvps
          .map((r) => ({ key: `rsvp-${r.eventId}`, event: events.find((e) => e.id === r.eventId) }))
          .filter((r): r is { key: string; event: NonNullable<(typeof events)[number]> } => {
            if (!r.event || seen.has(r.event.id)) return false;
            seen.add(r.event.id);
            return true;
          }),
      );
  }, [orders, events, rsvps]);
  const upcoming = rows.filter((r) => r.event.startDate >= today);
  const past = rows.filter((r) => r.event.startDate < today);
  const list = tab === "upcoming" ? upcoming : past;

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
      {rows.length === 0 ? (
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
