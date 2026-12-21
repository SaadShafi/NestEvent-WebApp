"use client";

import Link from "next/link";
import { useState } from "react";
import { compact, money } from "@/lib/data";
import { conversion, eventLinks } from "@/lib/marketing";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconChevronRight, IconPlus, IconSearch } from "@/components/ui/icons";
import { OpsPage, OpsTitle } from "../_lib/ops-ui";
import { EventMiniCard, MiniStat, SourceIcon } from "../_lib/marketing-ui";
import { ChoicePills } from "../../new/_lib/wizard-ui";

type Range = "7" | "30" | "90" | "all";

/** Figma "Tracking Link": event totals, search, date filter, All Tracking Links → Create Link. */
export function TrackingLinks({ id }: { id: string }) {
  return <OpsPage id={id} width="lg">{(event) => <List event={event} />}</OpsPage>;
}

function List({ event }: { event: EventItem }) {
  const [q, setQ] = useState("");
  const [range, setRange] = useState<Range>("all");
  const [now] = useState(() => Date.now());
  const base = `/organizer/events/${event.id}/tracking-links`;
  const all = eventLinks(event);
  const cutoff = range === "all" ? 0 : now - Number(range) * 24 * 3600_000;
  const links = all.filter(
    (l) =>
      (!q.trim() || `${l.name} ${l.source}`.toLowerCase().includes(q.trim().toLowerCase())) &&
      new Date(l.lastActivity ?? l.createdAt).getTime() >= cutoff,
  );
  const t = links.reduce((a, l) => ({ clicks: a.clicks + l.clicks, sales: a.sales + l.sales, revenue: a.revenue + l.revenue }), { clicks: 0, sales: 0, revenue: 0 });

  return (
    <div className="flex flex-col gap-6">
      <OpsTitle event={event}>Tracking Links</OpsTitle>
      <EventMiniCard event={event} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MiniStat label="Clicks" value={compact(t.clicks)} />
        <MiniStat label="Sales" value={t.sales} />
        <MiniStat label="Revenue" value={money(t.revenue)} />
        <MiniStat label="Conversion" value={conversion(t.sales, t.clicks)} />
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

      {links.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">{all.length ? "No links match your filters." : "No tracking links yet."}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {links.map((l) => (
            <li key={l.id}>
              <Link href={`${base}/${l.id}`} className="flex flex-col gap-4 rounded-[24px] bg-surface-2 px-5 py-4 transition hover:bg-surface-3/40">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
                    <SourceIcon source={l.source} size={20} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[16px] font-semibold text-text">{l.name}</span>
                    <span className="text-xs text-dim">{l.source}</span>
                  </span>
                  <IconChevronRight size={18} className="shrink-0 text-text" />
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <Stat label="Clicks" value={compact(l.clicks)} />
                  <Stat label="Sales" value={String(l.sales)} />
                  <Stat label="Revenue" value={money(l.revenue).replace(/\.00$/, "")} />
                  <Stat label="Conv." value={conversion(l.sales, l.clicks)} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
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
