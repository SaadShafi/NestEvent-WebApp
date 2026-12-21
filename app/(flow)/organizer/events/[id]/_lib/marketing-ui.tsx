"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { formatEventDate } from "@/lib/data";
import { promoState } from "@/lib/marketing";
import type { EventItem, PromoCode, TrackingSource } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  IconDots,
  IconInstagram,
  IconLink,
  IconMail,
  IconMessage,
  IconShare,
  IconSnapchat,
  IconTeam,
} from "@/components/ui/icons";

/** Event thumbnail card shown on top of promo / tracking link screens. */
export function EventMiniCard({ event, action }: { event: EventItem; action?: ReactNode }) {
  return (
    <div className="flex items-center gap-4 rounded-[24px] bg-surface-2 p-3 pr-4">
      <span className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[16px] bg-surface-3">
        <Image src={event.cover} alt="" fill sizes="72px" className="object-cover" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-[16px] font-semibold text-text">{event.title}</span>
        <span className="truncate text-[13px] text-muted">{formatEventDate(event)}</span>
      </div>
      {action}
    </div>
  );
}

/** Small stat tile (Uses / Revenue / Clicks …). */
export function MiniStat({ label, value, className }: { label: string; value: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1 rounded-[20px] bg-surface-2 px-4 py-4", className)}>
      <span className="text-xs text-muted">{label}</span>
      <span className="truncate text-[22px] font-semibold text-text">{value}</span>
    </div>
  );
}

/* ---------- promo codes ---------- */

/** promoState() with the API's "no usage limit" (0) treated as unlimited. */
export const promoStateOf = (p: PromoCode) => promoState({ ...p, usageLimit: p.usageLimit || Number.POSITIVE_INFINITY });

/** "12 / 500 uses" or "12 uses" when unlimited. */
export const promoUses = (p: PromoCode) => (p.usageLimit ? `${p.uses} / ${p.usageLimit} uses` : `${p.uses} ${p.uses === 1 ? "use" : "uses"}`);

/* ---------- tracking link sources ---------- */


function IconTikTok({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M16.6 3c.4 2 1.7 3.4 3.9 3.6v3a7.3 7.3 0 0 1-3.9-1.2v6.4A5.8 5.8 0 1 1 10.8 9v3.1a2.8 2.8 0 1 0 2.8 2.8V3h3Z" />
    </svg>
  );
}

export function SourceIcon({ source, size = 22 }: { source: TrackingSource; size?: number }) {
  switch (source) {
    case "Instagram":
      return <IconInstagram size={size} />;
    case "TikTok":
      return <IconTikTok size={size} />;
    case "Snapchat":
      return <IconSnapchat size={size} />;
    case "Share":
      return <IconShare size={size} />;
    case "Community":
      return <IconTeam size={size} />;
    case "Email":
      return <IconMail size={size} />;
    case "Message":
      return <IconMessage size={size} />;
    case "Link":
      return <IconLink size={size} />;
    default:
      return <IconDots size={size} />;
  }
}
