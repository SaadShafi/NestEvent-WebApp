"use client";

import type { ReactNode } from "react";
import type { DoorSalesSettings, EventItem } from "@/lib/types";
import { cn } from "@/lib/utils";

export const doorSettings = (event: EventItem): DoorSalesSettings =>
  event.doorSales ?? { enabled: false, ticketIds: event.ticketTypes.map((t) => t.id), payment: "both", issuance: "qr" };

export const PAYMENT_LABEL: Record<DoorSalesSettings["payment"], string> = { cash: "Cash", card: "Card", both: "Cash & Card" };
export const ISSUANCE_LABEL: Record<DoorSalesSettings["issuance"], string> = { qr: "Digital QR ticket", printed: "Printed ticket" };

/** Figma "Sales Overview" stat tile. */
export function StatTile({ label, value, accent }: { label: string; value: ReactNode; accent?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-1 rounded-[24px] px-5 py-5", accent ? "bg-accent-gradient text-white" : "bg-surface-2")}>
      <span className={cn("text-[13px]", accent ? "text-white/85" : "text-muted")}>{label}</span>
      <span className="font-display text-[34px] font-extrabold leading-none">{value}</span>
    </div>
  );
}
