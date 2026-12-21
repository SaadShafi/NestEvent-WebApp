"use client";

import type { ReactNode } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { DisplayTitle } from "@/components/ui/primitives";

/** Campaign tabs (the API's `view` for SMS blasts; boost statuses are grouped the same way). */
export type CampaignView = "pending" | "active" | "completed" | "rejected";
export const STATUS_TABS: { value: CampaignView; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "rejected", label: "Rejected" },
];

export function MarketingPage({ title, sub, back = "/dashboard?tab=marketing", children, width = "lg" }: { title: ReactNode; sub?: string; back?: string; children: ReactNode; width?: "md" | "lg" }) {
  return (
    <FlowPage title="Back" backHref={back} width={width}>
      <div className="flex flex-col gap-6">
        <DisplayTitle sub={sub}>{title}</DisplayTitle>
        {children}
      </div>
    </FlowPage>
  );
}

export function StatGrid({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((it) => (
        <div key={it.label} className="flex flex-col gap-1 rounded-[20px] bg-surface-2 px-4 py-4">
          <span className="text-xs text-muted">{it.label}</span>
          <span className="truncate text-[24px] font-semibold text-text">{it.value}</span>
        </div>
      ))}
    </div>
  );
}

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
