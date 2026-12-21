"use client";

import Image from "next/image";
import { useState } from "react";
import { compact, money } from "@/lib/data";
import { useNest } from "@/lib/store";
import type { CampaignStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconPlus, IconSearch } from "@/components/ui/icons";
import { UnderlineTabs } from "../../events/[id]/_lib/ops-ui";
import { MarketingPage, shortDate, StatGrid, STATUS_TABS } from "../_shared";

/** Figma "Boost Event": stats, Active / Completed / Rejected, search, boosted event cards → Create Boost Event. */
export default function BoostEventsPage() {
  const boosts = useNest((s) => s.boosts);
  const events = useNest((s) => s.events);
  const [tab, setTab] = useState<CampaignStatus>("active");
  const [q, setQ] = useState("");
  const titleOf = (id: string) => events.find((e) => e.id === id)?.title ?? "Deleted event";
  const counted = boosts.filter((b) => b.status !== "rejected");
  const shown = boosts.filter((b) => b.status === tab && (!q.trim() || titleOf(b.eventId).toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <MarketingPage title="Boost Event" sub="Pay for priority placement in Explore and search.">
      <StatGrid
        items={[
          { label: "Active Boosts", value: boosts.filter((b) => b.status === "active").length },
          { label: "Impressions", value: compact(counted.reduce((n, b) => n + b.impressions, 0)) },
          { label: "Clicks", value: compact(counted.reduce((n, b) => n + b.clicks, 0)) },
          { label: "Spend", value: money(counted.reduce((n, b) => n + b.total, 0)) },
        ]}
      />
      <UnderlineTabs tabs={STATUS_TABS} value={tab} onChange={setTab} />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events" left={<IconSearch size={18} />} aria-label="Search boosted events" />
      {shown.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No {tab} boosts{q ? " match your search" : ""}.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {shown.map((b) => {
            const ev = events.find((e) => e.id === b.eventId);
            return (
              <li key={b.id} className="flex gap-4 rounded-[24px] bg-surface-2 p-3 pr-4">
                <span className="relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-[18px] bg-surface-3">
                  {ev && <Image src={ev.cover} alt="" fill sizes="92px" className="object-cover" />}
                </span>
                <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                  <span className="truncate text-[16px] font-semibold text-text">{titleOf(b.eventId)}</span>
                  <span className="text-xs text-dim">
                    {b.days} {b.days === 1 ? "day" : "days"} · {money(b.dailyBudget)}/day · from {shortDate(b.startsAt)}
                  </span>
                  <span className="text-sm text-muted">
                    {compact(b.impressions)} impressions · {compact(b.clicks)} clicks
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Button size="lg" block href="/organizer/marketing/boost/new" icon={<IconPlus size={18} />}>
        Create Boost Event
      </Button>
    </MarketingPage>
  );
}
