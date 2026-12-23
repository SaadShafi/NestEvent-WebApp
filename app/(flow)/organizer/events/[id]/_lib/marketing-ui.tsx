"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { formatEventDate } from "@/lib/data";
import { promoState, type TrackingChannel } from "@/lib/marketing";
import type { EventItem, PromoCode, TrackingSource } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  IconDots,
  IconGlobe,
  IconInstagram,
  IconLink,
  IconMail,
  IconMessage,
  IconShare,
  IconSnapchat,
  IconTeam,
  IconX,
  IconYoutube,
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

function IconFacebook({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4A21 21 0 0 0 14.3 4c-2.3 0-3.9 1.4-3.9 4v2.5H7.8v3h2.6V21h3.1Z" />
    </svg>
  );
}

function IconQr({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18v2M18 14h2" />
    </svg>
  );
}

/** Icon for an API tracking channel (instagram, tiktok, … qr, other). */
export function ChannelIcon({ channel, size = 22 }: { channel: TrackingChannel; size?: number }) {
  switch (channel) {
    case "instagram":
      return <IconInstagram size={size} />;
    case "tiktok":
      return <IconTikTok size={size} />;
    case "snapchat":
      return <IconSnapchat size={size} />;
    case "facebook":
      return <IconFacebook size={size} />;
    case "x":
      return <IconX size={size} />;
    case "youtube":
      return <IconYoutube size={size} />;
    case "email":
      return <IconMail size={size} />;
    case "sms":
      return <IconMessage size={size} />;
    case "website":
      return <IconGlobe size={size} />;
    case "influencer":
      return <IconTeam size={size} />;
    case "qr":
      return <IconQr size={size} />;
    default:
      return <IconLink size={size} />;
  }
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
