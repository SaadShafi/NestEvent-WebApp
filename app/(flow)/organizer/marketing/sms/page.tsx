"use client";

import { useState } from "react";
import { compact } from "@/lib/data";
import { useNest } from "@/lib/store";
import type { CampaignStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconMail, IconPlus, IconSearch } from "@/components/ui/icons";
import { UnderlineTabs } from "../../events/[id]/_lib/ops-ui";
import { MarketingPage, shortDate, StatGrid, STATUS_TABS } from "../_shared";

/** Figma "SMS Blast": Sent / Delivered / Failed / Pending, Active / Completed / Rejected tabs, search, Create SMS Blast. */
export default function SmsBlastPage() {
  const blasts = useNest((s) => s.smsBlasts);
  const events = useNest((s) => s.events);
  const [tab, setTab] = useState<CampaignStatus>("active");
  const [q, setQ] = useState("");
  const sum = (k: "recipients" | "delivered" | "failed" | "pending") => blasts.filter((b) => b.status !== "rejected").reduce((n, b) => n + b[k], 0);
  const shown = blasts.filter((b) => b.status === tab && (!q.trim() || `${b.title} ${b.message}`.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <MarketingPage title="SMS Blast" sub="Message your past and upcoming attendees.">
      <StatGrid
        items={[
          { label: "Sent", value: compact(sum("recipients")) },
          { label: "Delivered", value: compact(sum("delivered")) },
          { label: "Failed", value: compact(sum("failed")) },
          { label: "Pending", value: compact(sum("pending")) },
        ]}
      />
      <UnderlineTabs tabs={STATUS_TABS} value={tab} onChange={setTab} />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search messages" left={<IconSearch size={18} />} aria-label="Search messages" />
      {shown.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No {tab} SMS blasts{q ? " match your search" : ""}.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((b) => {
            const ev = b.eventId ? events.find((e) => e.id === b.eventId) : undefined;
            return (
              <li key={b.id} className="flex gap-4 rounded-[24px] bg-surface-2 px-5 py-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
                  <IconMail size={22} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-xs text-dim">
                    Sent {shortDate(b.createdAt)} · {b.recipients.toLocaleString("en-US")} recipients · {ev ? ev.title : "All events"}
                  </span>
                  <span className="text-[16px] font-semibold text-text">{b.title}</span>
                  <span className="line-clamp-2 text-sm text-muted">{b.message}</span>
                  {b.status === "rejected" && <span className="text-xs text-danger">Rejected: marketing messages must go to consented contacts only.</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Button size="lg" block href="/organizer/marketing/sms/new" icon={<IconPlus size={18} />}>
        Create SMS Blast
      </Button>
    </MarketingPage>
  );
}
