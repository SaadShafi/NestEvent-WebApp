import type { CartLine, EventItem, PromoCode, TrackingLink, TrackingSource } from "./types";

/** Promo codes of an event (as loaded from the API); no demo codes. */
export function eventPromos(event: Pick<EventItem, "id" | "promoCodes" | "startDate">): PromoCode[] {
  return event.promoCodes ?? [];
}

export type PromoState = "active" | "paused" | "scheduled" | "expired" | "used-up";

export function promoState(p: PromoCode, today = new Date().toISOString().slice(0, 10)): PromoState {
  if (p.paused) return "paused";
  if (p.uses >= p.usageLimit) return "used-up";
  if (today < p.starts) return "scheduled";
  if (p.expires && today > p.expires) return "expired";
  return "active";
}

export const PROMO_STATE_LABEL: Record<PromoState, string> = {
  active: "Active",
  paused: "Paused",
  scheduled: "Scheduled",
  expired: "Expired",
  "used-up": "Limit reached",
};

export const promoLabel = (p: PromoCode) => (p.kind === "percent" ? `${p.value}% off` : `$${p.value} off`);

/**
 * Checks a promo code against an event and the cart. Returns the discount as a fraction of the
 * ticket subtotal (what placeOrder takes) or an error message for the guest.
 */
export function applyPromo(
  event: Pick<EventItem, "id" | "promoCodes" | "startDate" | "ticketTypes">,
  code: string,
  lines: CartLine[],
  usedByMe = 0,
): { fraction: number; error?: undefined } | { error: string; fraction?: undefined } {
  const c = code.trim().toUpperCase();
  const promo = eventPromos(event).find((p) => p.code === c);
  if (!promo) return { error: "Invalid promo code" };
  const state = promoState(promo);
  if (state === "paused") return { error: "This promo code is paused" };
  if (state === "scheduled") return { error: "This promo code isn't active yet" };
  if (state === "expired") return { error: "This promo code has expired" };
  if (state === "used-up") return { error: "This promo code has reached its usage limit" };
  if (usedByMe >= promo.perUserLimit) return { error: "You've already used this promo code" };

  const priceOf = (id: string) => event.ticketTypes.find((t) => t.id === id)?.price ?? 0;
  const subtotal = lines.reduce((n, l) => n + l.qty * priceOf(l.ticketTypeId), 0);
  const eligible = lines
    .filter((l) => promo.appliesTo === "all" || (promo.ticketIds ?? []).includes(l.ticketTypeId))
    .reduce((n, l) => n + l.qty * priceOf(l.ticketTypeId), 0);
  if (!subtotal || !eligible) return { error: "This code doesn't apply to the tickets in your cart" };
  const off = promo.kind === "percent" ? (eligible * promo.value) / 100 : Math.min(promo.value, eligible);
  return { fraction: Math.min(1, off / subtotal) };
}

export const TRACKING_SOURCES: TrackingSource[] = ["Instagram", "TikTok", "Snapchat", "Share", "Community", "Email", "Message", "Link", "Other"];

/** Where a tracking link is shared (API `channel`, reporting only). */
export type TrackingChannel = "instagram" | "tiktok" | "snapchat" | "facebook" | "x" | "youtube" | "email" | "sms" | "website" | "influencer" | "qr" | "other";

export const TRACKING_CHANNELS: { value: TrackingChannel; label: string }[] = [
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "snapchat", label: "Snapchat" },
  { value: "facebook", label: "Facebook" },
  { value: "x", label: "X" },
  { value: "youtube", label: "YouTube" },
  { value: "email", label: "Email" },
  { value: "sms", label: "SMS" },
  { value: "website", label: "Website" },
  { value: "influencer", label: "Influencer" },
  { value: "qr", label: "QR Code" },
  { value: "other", label: "Other" },
];

export const channelLabel = (c?: string | null) => TRACKING_CHANNELS.find((x) => x.value === c)?.label ?? "Other";

export function trackingUrl(eventId: string, name: string) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "link";
  return `https://nest.app/e/${eventId}?ref=${slug}`;
}

/** Tracking links of an event (as loaded from the API); no demo channels. */
export function eventLinks(event: Pick<EventItem, "id" | "trackingLinks" | "createdAt">): TrackingLink[] {
  return event.trackingLinks ?? [];
}

export const conversion = (sales: number, clicks: number) => (clicks ? `${((sales / clicks) * 100).toFixed(1)}%` : "—");
