import type { CartLine, EventItem, PromoCode, TrackingLink, TrackingSource } from "./types";
import { hashString } from "./utils";

/** Promo codes of an event; events that never saved any start with the Figma demo code (NEST10). */
export function eventPromos(event: Pick<EventItem, "id" | "promoCodes" | "startDate">): PromoCode[] {
  if (event.promoCodes) return event.promoCodes;
  const start = event.startDate || "2026-12-31";
  return [
    {
      id: `${event.id}-promo-nest10`,
      code: "NEST10",
      kind: "percent",
      value: 10,
      appliesTo: "all",
      usageLimit: 500,
      perUserLimit: 1,
      starts: "2026-08-01",
      expires: start > "2027-06-30" ? start : "2027-06-30",
      uses: 84,
      revenue: 9240,
      discounted: 1026,
      views: 1290,
    },
  ];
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

/** Built-in platform codes that work on any event. */
const PLATFORM_PROMOS: Record<string, number> = { EARLY25: 0.25 };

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
  if (!promo) return c in PLATFORM_PROMOS ? { fraction: PLATFORM_PROMOS[c] } : { error: "Invalid promo code" };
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

export function trackingUrl(eventId: string, name: string) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "link";
  return `https://nest.app/e/${eventId}?ref=${slug}`;
}

/** Tracking links of an event; until the organizer saves any, the Figma demo channels are shown. */
export function eventLinks(event: Pick<EventItem, "id" | "trackingLinks" | "createdAt">): TrackingLink[] {
  if (event.trackingLinks) return event.trackingLinks;
  const seeds: [string, TrackingSource][] = [
    ["Instagram Story", "Instagram"],
    ["TikTok Campaign", "TikTok"],
    ["Snapchat Promo", "Snapchat"],
    ["Blog Partner", "Link"],
  ];
  return seeds.map(([name, source], i) => {
    const h = hashString(`${event.id}-${name}`);
    const clicks = 300 + (h % 1500);
    const sales = Math.round(clicks * (0.03 + (h % 7) / 100));
    return {
      id: `${event.id}-link-${i}`,
      name,
      source,
      url: trackingUrl(event.id, name),
      clicks,
      sales,
      revenue: sales * (35 + (h % 60)),
      createdAt: "2026-11-01T10:00:00.000Z",
      lastActivity: "2026-12-19T21:15:00.000Z",
    };
  });
}

export const conversion = (sales: number, clicks: number) => (clicks ? `${((sales / clicks) * 100).toFixed(1)}%` : "—");
