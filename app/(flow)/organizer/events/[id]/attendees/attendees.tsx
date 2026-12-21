"use client";

import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { TicketDto } from "@/lib/api/types";
import type { EventItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/form";
import { IconSearch } from "@/components/ui/icons";
import { Avatar, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { usePaged } from "../_lib/event-ops";
import { LoadMore, LoadState, OpsPage, UnderlineTabs } from "../_lib/ops-ui";

const REACTIONS = ["👋", "❤️", "🥳", "👍"] as const;

type Tab = "all" | "scanned" | "not_scanned" | "guest_list";
const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "scanned", label: "Checked In" },
  { value: "not_scanned", label: "Not In" },
  { value: "guest_list", label: "Guest List" },
];

interface Attendee {
  id: string;
  name: string;
  sub: string;
}

export function Attendees({ id }: { id: string }) {
  return (
    <OpsPage id={id} width="full" doorManager>
      {(event) => <AttendeeGrid event={event} />}
    </OpsPage>
  );
}

/** Attendees / guest list: GET /events/:id/tickets?tab=…&q=… grouped into one card per holder. */
function AttendeeGrid({ event }: { event: EventItem }) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");

  // debounce the search box
  useEffect(() => {
    const t = window.setTimeout(() => setQ(query.trim()), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  const tickets = usePaged<TicketDto>(`${event.id}:${tab}:${q}`, (page) =>
    api.tickets.ofEvent(event.id, { tab, q: q || undefined, page, limit: 100 }),
  );

  const list = useMemo<Attendee[]>(() => {
    const by = new Map<string, { name: string; types: Map<string, number> }>();
    for (const t of tickets.items) {
      if (t.status === "refunded" || t.status === "cancelled" || t.status === "void") continue;
      const name = t.holderName || "Guest";
      const key = `${t.ownerId}:${name}`;
      const entry = by.get(key) ?? { name, types: new Map<string, number>() };
      entry.types.set(t.ticketTypeName, (entry.types.get(t.ticketTypeName) ?? 0) + 1);
      by.set(key, entry);
    }
    return [...by.entries()].map(([key, v]) => ({
      id: key,
      name: v.name,
      sub: [...v.types.entries()].map(([n, c]) => (c > 1 ? `${n} × ${c}` : n)).join(", "),
    }));
  }, [tickets.items]);

  const [counts, setCounts] = useState<Record<string, number>>({});
  const bump = (attendeeId: string, emoji: string) => {
    const key = `${attendeeId}:${emoji}`;
    setCounts((c) => ({ ...c, [key]: (c[key] ?? 0) + 1 }));
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end">
        <div className="md:flex-1">
          <UnderlineTabs tabs={TABS} value={tab} onChange={setTab} />
        </div>
        <div className="md:w-[320px]">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search guests" left={<IconSearch size={18} />} aria-label="Search guests" />
        </div>
      </div>

      {tickets.loading || (tickets.error && !list.length) ? (
        <LoadState loading={tickets.loading} error={tickets.error} onRetry={tickets.reload} />
      ) : list.length === 0 ? (
        <EmptyState
          title={q ? "No guests found" : tab === "scanned" ? "Nobody checked in yet" : "No attendees yet"}
          sub={q ? "Try a different name or ticket code." : "Guests show up here once they have a ticket for this event."}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8">
          {list.map((a) => (
            <div key={a.id} className="flex flex-col items-center gap-2 rounded-[18px] bg-surface-2 p-3">
              <Avatar size={64} alt={a.name} />
              <span className="text-center text-[11px] text-text">{a.name}</span>
              <span className="-mt-1.5 line-clamp-1 text-center text-[10px] text-dim">{a.sub}</span>
              <div className="flex items-center gap-1">
                {REACTIONS.map((r) => {
                  const n = counts[`${a.id}:${r}`] ?? 0;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => bump(a.id, r)}
                      className={cn(
                        "relative grid h-7 w-7 place-items-center rounded-full text-base transition hover:scale-110 hover:bg-surface",
                        n > 0 && "bg-surface",
                      )}
                      aria-label={`React ${r} to ${a.name}`}
                    >
                      {r}
                      {n > 0 && (
                        <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9px] font-semibold text-white">
                          {n}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      <LoadMore show={tickets.hasMore && !tickets.loading} loading={tickets.loadingMore} onClick={() => tickets.loadMore().catch((e) => toast(errorMessage(e), "error"))} />
    </div>
  );
}
