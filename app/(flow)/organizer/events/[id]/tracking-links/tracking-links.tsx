"use client";

import Link from "next/link";
import { useState } from "react";
import { api, errorMessage, fromCents } from "@/lib/api";
import { trackingFromApi } from "@/lib/api/mappers";
import type { TrackingLinkDto } from "@/lib/api/types";
import { compact, money } from "@/lib/data";
import { channelLabel, conversion } from "@/lib/marketing";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconChevronRight, IconPlus, IconSearch } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { useLoad, usePaged } from "../_lib/event-ops";
import { LoadMore, LoadState, OpsPage, OpsTitle } from "../_lib/ops-ui";
import { ChannelIcon, EventMiniCard, MiniStat } from "../_lib/marketing-ui";
import { ChoicePills } from "../../new/_lib/wizard-ui";

type Range = "7" | "30" | "90" | "all";
type Totals = { clicks: number; sales: number; revenue: number };

/** Figma "Tracking Link": event totals, search, date filter, All Tracking Links → Create Link. */
export function TrackingLinks({ id }: { id: string }) {
  return <OpsPage id={id} width="lg">{(event) => <List event={event} />}</OpsPage>;
}

function List({ event }: { event: EventItem }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [range, setRange] = useState<Range>("all");
  const base = `/organizer/events/${event.id}/tracking-links`;
  // GET /organizations/:orgId/tracking-links?eventId=… (lifetime totals)
  const list = usePaged<TrackingLinkDto>(`${event.organizationId}:${event.id}`, (page) =>
    api.trackingLinks.list(event.organizationId, { eventId: event.id, sort: "recent", page, limit: 100 }),
  );
  const all = list.items.map(trackingFromApi);
  // 7D / 30D / 90D: GET /tracking-links/:id?period=… per link (period totals)
  const ids = all.map((l) => l.id).join(",");
  const period = useLoad<Record<string, Totals>>(range !== "all" && ids ? `${range}:${ids}` : null, async () => {
    const rows = await Promise.all(all.map((l) => api.trackingLinks.performance(l.id, `${range}d` as "7d" | "30d" | "90d")));
    return Object.fromEntries(rows.map((r) => [r.id, { clicks: r.periodStats.clicks, sales: r.periodStats.orders, revenue: fromCents(r.periodStats.grossSales) }]));
  });
  const statsOf = (l: (typeof all)[number]): Totals => (range === "all" ? l : (period.data?.[l.id] ?? { clicks: 0, sales: 0, revenue: 0 }));
  const links = all.filter((l) => !q.trim() || `${l.name} ${channelLabel(l.channel)} ${l.label}`.toLowerCase().includes(q.trim().toLowerCase()));
  const t = links.reduce((a, l) => {
    const s = statsOf(l);
    return { clicks: a.clicks + s.clicks, sales: a.sales + s.sales, revenue: a.revenue + s.revenue };
  }, { clicks: 0, sales: 0, revenue: 0 });
  const periodLoading = range !== "all" && period.loading;

  return (
    <div className="flex flex-col gap-6">
      <OpsTitle event={event}>Tracking Links</OpsTitle>
      <EventMiniCard event={event} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MiniStat label="Clicks" value={periodLoading ? "…" : compact(t.clicks)} />
        <MiniStat label="Sales" value={periodLoading ? "…" : t.sales} />
        <MiniStat label="Revenue" value={periodLoading ? "…" : money(t.revenue)} />
        <MiniStat label="Conversion" value={periodLoading ? "…" : conversion(t.sales, t.clicks)} />
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="md:flex-1">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search links" left={<IconSearch size={18} />} aria-label="Search links" />
        </div>
        <div className="md:w-[420px]">
          <ChoicePills
            value={range}
            onChange={setRange}
            options={[
              { value: "7", label: "7D" },
              { value: "30", label: "30D" },
              { value: "90", label: "90D" },
              { value: "all", label: "All" },
            ]}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[18px] font-semibold text-text">All Tracking Links</h2>
        <Button href={`${base}/new`} size="sm" icon={<IconPlus size={16} />}>
          Create Link
        </Button>
      </div>

      {list.loading || (list.error && !all.length) ? (
        <LoadState loading={list.loading} error={list.error} onRetry={list.reload} />
      ) : links.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">{all.length ? "No links match your filters." : "No tracking links yet."}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {links.map((l) => {
            const s = statsOf(l);
            return (
            <li key={l.id}>
              <Link href={`${base}/${l.id}`} className="flex flex-col gap-4 rounded-[24px] bg-surface-2 px-5 py-4 transition hover:bg-surface-3/40">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
                    <ChannelIcon channel={l.channel} size={20} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[16px] font-semibold text-text">{l.name}</span>
                    <span className="text-xs text-dim">
                      {channelLabel(l.channel)}
                      {l.label && ` · ${l.label}`}
                      {!l.active && " · Inactive"}
                    </span>
                  </span>
                  <IconChevronRight size={18} className="shrink-0 text-text" />
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <Stat label="Clicks" value={periodLoading ? "…" : compact(s.clicks)} />
                  <Stat label="Sales" value={periodLoading ? "…" : String(s.sales)} />
                  <Stat label="Revenue" value={periodLoading ? "…" : money(s.revenue).replace(/\.00$/, "")} />
                  <Stat label="Conv." value={periodLoading ? "…" : conversion(s.sales, s.clicks)} />
                </div>
              </Link>
            </li>
            );
          })}
        </ul>
      )}
      <LoadMore show={list.hasMore && !list.loading} loading={list.loadingMore} onClick={() => list.loadMore().catch((e) => toast(errorMessage(e), "error"))} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex flex-col rounded-[14px] bg-surface px-1 py-2">
      <span className="truncate text-[14px] font-semibold text-text">{value}</span>
      <span className="text-[11px] text-dim">{label}</span>
    </span>
  );
}
