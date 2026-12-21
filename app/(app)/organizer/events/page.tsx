"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage, type HostTab } from "@/lib/api";
import { eventFromApi } from "@/lib/api/mappers";
import { useNest } from "@/lib/store";
import type { EventItem } from "@/lib/types";
import { uid } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { PillTabs } from "@/components/ui/form";
import { EmptyState, PageTitle, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

type Tab = "live" | "draft" | "past";

const TABS: { value: Tab; label: string }[] = [
  { value: "live", label: "Live" },
  { value: "draft", label: "Drafts" },
  { value: "past", label: "Past" },
];

/** UI tab → GET /events/mine tab ("drafts" includes events in review). */
const API_TAB: Record<Tab, HostTab> = { live: "live", draft: "drafts", past: "past" };

export default function MyEventsPage() {
  const router = useRouter();
  const toast = useToast();
  const role = useNest((s) => s.role);
  const setRole = useNest((s) => s.setRole);
  const signedIn = useNest((s) => !!s.user);
  const setDraft = useNest((s) => s.setDraft);
  const [tab, setTab] = useState<Tab>("live");
  // events across all my organizations (owner, event manager and door manager)
  const [lists, setLists] = useState<Partial<Record<Tab, EventItem[]>>>({});
  const shown = lists[tab] ?? [];
  const loading = signedIn && !lists[tab];

  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    api.events
      .mine({ tab: API_TAB[tab], limit: 100 })
      .then((res) => {
        if (!alive) return;
        const items = res.data.map(eventFromApi);
        useNest.getState().upsertEvents(items);
        setLists((l) => ({ ...l, [tab]: items }));
      })
      .catch((e) => {
        if (!alive) return;
        toast(errorMessage(e), "error");
        setLists((l) => ({ ...l, [tab]: l[tab] ?? [] }));
      });
    return () => {
      alive = false;
    };
  }, [tab, signedIn, toast]);

  const createEvent = () => {
    setDraft({ id: uid("draft"), step: 1 });
    router.push("/organizer/events/new/details");
  };

  return (
    <div className="flex flex-col gap-7">
      <PageTitle>My Events</PageTitle>

      {role !== "organizer" && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-accent/40 bg-surface-2 px-6 py-5">
          <div>
            <p className="font-semibold text-text">You are browsing as a guest</p>
            <p className="text-sm text-dim">Switch to the organizer role to create and manage events.</p>
          </div>
          <Button variant="primary" size="sm" onClick={() => setRole("organizer")}>
            Switch to Organizer
          </Button>
        </div>
      )}

      <PillTabs tabs={TABS} value={tab} onChange={setTab} className="w-full max-w-[790px]" />

      {loading ? (
        <Spinner />
      ) : shown.length === 0 ? (
        <EmptyState
          title={tab === "draft" ? "No drafts yet" : tab === "past" ? "No past events" : "No live events"}
          sub="Create an event and it will show up here once it is saved."
          action={
            <Button variant="primary" onClick={createEvent}>
              Create Event
            </Button>
          }
        />
      ) : (
        <div className="flex flex-wrap gap-4">
          {shown.map((e) => (
            <EventCard key={e.id} event={e} compact href={`/organizer/events/${e.id}`} />
          ))}
        </div>
      )}
    </div>
  );
}
