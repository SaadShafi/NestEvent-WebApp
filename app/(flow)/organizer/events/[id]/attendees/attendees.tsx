"use client";

import { useEffect, useMemo, useState } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import type { TicketDto, WaitlistEntryDto } from "@/lib/api/types";
import { eventRole } from "@/lib/team-role";
import type { EventItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconSearch } from "@/components/ui/icons";
import { Avatar, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { usePaged } from "../_lib/event-ops";
import { stamp } from "../_lib/event-ops";
import { LoadMore, LoadState, OpsPage, StatusPill, UnderlineTabs } from "../_lib/ops-ui";

const REACTIONS = ["👋", "❤️", "🥳", "👍"] as const;

type Tab = "all" | "scanned" | "not_scanned" | "guest_list" | "waitlist";
const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "scanned", label: "Checked In" },
  { value: "not_scanned", label: "Not In" },
  { value: "guest_list", label: "Guest List" },
];
// the host waitlist (GET /events/:id/waitlist) is owner / Event Manager only
const MANAGER_TABS: { value: Tab; label: string }[] = [...TABS, { value: "waitlist", label: "Waitlist" }];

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

  const manager = eventRole(event) !== "Door Manager";
  const waitlist = tab === "waitlist";
  const tickets = usePaged<TicketDto>(waitlist ? null : `${event.id}:${tab}:${q}`, (page) =>
    api.tickets.ofEvent(event.id, { tab: tab === "waitlist" ? "all" : tab, q: q || undefined, page, limit: 100 }),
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
          <UnderlineTabs tabs={manager ? MANAGER_TABS : TABS} value={tab} onChange={setTab} />
        </div>
        {!waitlist && (
          <div className="md:w-[320px]">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search guests" left={<IconSearch size={18} />} aria-label="Search guests" />
          </div>
        )}
      </div>

      {waitlist ? (
        <Waitlist event={event} />
      ) : tickets.loading || (tickets.error && !list.length) ? (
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
      {!waitlist && (
        <LoadMore show={tickets.hasMore && !tickets.loading} loading={tickets.loadingMore} onClick={() => tickets.loadMore().catch((e) => toast(errorMessage(e), "error"))} />
      )}
    </div>
  );
}

/** Host waitlist: GET /events/:id/waitlist (waiting + offered, by position) with "Offer spot" (POST …/waitlist/:entryId/offer). */
function Waitlist({ event }: { event: EventItem }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const list = usePaged<WaitlistEntryDto>(`${event.id}:waitlist`, (page) => api.waitlist.ofEvent(event.id, { page, limit: 50 }));
  const typeName = (id?: string) => (id ? event.ticketTypes.find((t) => t.id === id)?.name : undefined) ?? "Any ticket";

  const offer = async (e: WaitlistEntryDto) => {
    setBusy(e.id);
    try {
      await api.waitlist.offer(event.id, e.id);
      toast(`Spot offered to ${e.user?.name ?? "this guest"}. They have a limited time to buy.`, "success");
      list.reload();
    } catch (err) {
      toast(
        isApiError(err, "NO_INVENTORY")
          ? "No tickets are available for this entry. Free up inventory (or add tickets) first."
          : isApiError(err, "ENTRY_NOT_FOUND")
            ? "This guest is no longer waiting."
            : errorMessage(err),
        "error",
      );
      if (isApiError(err, "ENTRY_NOT_FOUND")) list.reload();
    } finally {
      setBusy(null);
    }
  };

  if (list.loading || (list.error && !list.items.length)) return <LoadState loading={list.loading} error={list.error} onRetry={list.reload} />;
  if (!list.items.length) return <EmptyState title="Nobody on the waitlist" sub="Guests who join the waitlist of a sold-out ticket show up here." />;

  return (
    <>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {list.items.map((e) => (
          <li key={e.id} className="flex items-center gap-4 rounded-[24px] bg-surface-2 px-5 py-4">
            <span className="w-8 shrink-0 text-center font-display text-[20px] font-bold text-dim">{e.position}</span>
            <Avatar size={44} src={e.user?.avatar} alt={e.user?.name ?? "Guest"} />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[16px] font-semibold text-text">{e.user?.name ?? "Guest"}</span>
              <span className="truncate text-xs text-dim">
                {typeName(e.ticketTypeId)} × {e.qty} · joined {stamp(e.createdAt)}
              </span>
              {e.status === "offered" && e.offerExpiresAt && <span className="text-xs text-accent">Offer expires {stamp(e.offerExpiresAt)}</span>}
            </div>
            {e.status === "offered" ? (
              <StatusPill label="Offered" tone="primary" />
            ) : (
              <Button size="sm" variant="white" loading={busy === e.id} disabled={!!busy && busy !== e.id} onClick={() => void offer(e)}>
                Offer spot
              </Button>
            )}
          </li>
        ))}
      </ul>
      <LoadMore show={list.hasMore} loading={list.loadingMore} onClick={() => list.loadMore().catch((err) => toast(errorMessage(err), "error"))} />
    </>
  );
}
