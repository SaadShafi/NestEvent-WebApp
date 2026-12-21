import type { EventItem, Organization } from "@/lib/types";

import { useNest } from "@/lib/store";

/** Organizations the signed-in user belongs to come from GET /organizations/me. */
export const MY_ORG = "";

const mine = (orgId?: string) => !!orgId && useNest.getState().myOrgs.some((o) => o.id === orgId);
export const isMyEvent = (e: EventItem) => mine(e.organizationId);
export const isMyOrg = (o: Organization) => mine(o.id);

export interface TicketTypeStat {
  id: string;
  name: string;
  sold: number;
  revenue: number;
}

export interface EventStats {
  revenue: number;
  sold: number;
  visits: number;
  byType: TicketTypeStat[];
}

/**
 * Sold / face-value revenue for one event from its own ticket types (EventDto.ticketTypes[].sold).
 * Used until (or when) the analytics endpoints have nothing better. Page visits are unknown → 0.
 */
export function eventStats(event: EventItem): EventStats {
  const byType = event.ticketTypes
    .map((t) => ({ id: t.id, name: t.name, sold: t.sold ?? 0, revenue: (t.sold ?? 0) * t.price }))
    .sort((a, b) => b.revenue - a.revenue || b.sold - a.sold);
  const sold = byType.reduce((a, t) => a + t.sold, 0) || event.guests || 0;
  const revenue = byType.reduce((a, t) => a + t.revenue, 0);
  return { revenue, sold, visits: 0, byType };
}

export function sumStats(list: Pick<EventStats, "revenue" | "sold" | "visits">[]) {
  return list.reduce(
    (t, s) => ({ revenue: t.revenue + s.revenue, sold: t.sold + s.sold, visits: t.visits + s.visits }),
    { revenue: 0, sold: 0, visits: 0 },
  );
}

/** "$24.6k" style compact currency for tight stat tiles. */
export function compactMoney(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `$${Math.round(n / 100) / 10}k`;
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export function conversionRate(sold: number, visits: number) {
  return visits > 0 ? `${((sold / visits) * 100).toFixed(1)}%` : "0%";
}

/* ------------------------------------------------------------------ */
/* Analytics / dashboard responses                                     */
/* ------------------------------------------------------------------ */
/*
 * GET /events/:id/analytics, GET /organizations/:orgId/analytics and GET /organizations/:orgId/dashboard
 * are documented without a response schema, so they are read defensively: every field is optional,
 * looked up under a few likely names (top level or inside totals / summary / kpis / financials),
 * and missing numbers fall back to 0. Money is assumed to be integer cents like the rest of the API.
 */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const SECTIONS = ["totals", "summary", "kpis", "overview", "financials", "financial", "stats", "sales", "last30Days", "last30"];

function at(o: unknown, path: string): unknown {
  let cur: unknown = o;
  for (const k of path.split(".")) {
    if (!isObj(cur)) return undefined;
    cur = cur[k];
  }
  return cur;
}

/** First finite number under any of `keys` in `o` or its usual sub-sections. */
function num(o: unknown, keys: string[], sections = SECTIONS): number | undefined {
  for (const scope of [o, ...sections.map((s) => at(o, s))]) {
    if (!isObj(scope)) continue;
    for (const k of keys) {
      const v = at(scope, k);
      if (typeof v === "number" && Number.isFinite(v)) return v;
      if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
      // { revenue: { gross: 1234 } }
      if (isObj(v)) {
        for (const inner of ["gross", "total", "net", "amount", "value", "count"]) {
          const x = v[inner];
          if (typeof x === "number" && Number.isFinite(x)) return x;
        }
      }
    }
  }
  return undefined;
}

function arr(o: unknown, keys: string[]): Obj[] {
  for (const scope of [o, ...SECTIONS.map((s) => at(o, s))]) {
    if (!isObj(scope)) continue;
    for (const k of keys) {
      const v = at(scope, k);
      if (Array.isArray(v)) return v.filter(isObj);
    }
  }
  return [];
}

const str = (o: Obj, keys: string[]) => {
  for (const k of keys) {
    const v = at(o, k);
    if (typeof v === "string" && v) return v;
  }
  return "";
};

const cents = (v: number | undefined) => (v ?? 0) / 100;

const REVENUE = ["revenue", "grossRevenue", "netRevenue", "totalRevenue", "gross", "netSales", "grossSales", "earnings", "amount"];
const SOLD = ["ticketsSold", "tickets", "sold", "totalTickets", "ticketCount", "quantity"];
const VIEWS = ["views", "pageViews", "visits", "totalViews", "pageVisits"];
const ATTENDEES = ["attendees", "totalAttendees", "checkedIn", "guests"];

export interface SeriesPoint {
  label: string;
  revenue: number;
  tickets: number;
  views: number;
}

export interface AnalyticsData {
  revenue: number;
  sold: number;
  views: number;
  /** percent (0–100) when the API sends it */
  conversion: number | null;
  series: SeriesPoint[];
  byType: TicketTypeStat[];
  promoRevenue: number;
  sources: { label: string; value: number }[];
  topEvents: { id: string; title: string; revenue: number; sold: number }[];
}

function seriesFrom(raw: unknown): SeriesPoint[] {
  const list = arr(raw, ["salesOverTime", "series", "timeline", "daily", "byDay", "byDate", "days", "points", "buckets", "sales"]);
  return list.map((p) => ({
    label: str(p, ["date", "day", "period", "month", "bucket", "label", "key", "_id"]),
    revenue: cents(num(p, REVENUE, [])),
    tickets: num(p, SOLD, []) ?? 0,
    views: num(p, VIEWS, []) ?? 0,
  }));
}

export function parseAnalytics(raw: unknown): AnalyticsData {
  const series = seriesFrom(raw);
  const byType = arr(raw, ["ticketTypes", "byTicketType", "ticketTypeBreakdown", "tickets"]).map((t) => {
    const sold = num(t, SOLD, []) ?? 0;
    return {
      id: str(t, ["ticketTypeId", "id", "_id"]) || str(t, ["name", "ticketTypeName", "label"]),
      name: str(t, ["name", "ticketTypeName", "label"]) || "Ticket",
      sold,
      revenue: cents(num(t, REVENUE, [])),
    };
  });
  const promos = arr(raw, ["promoCodes", "promos", "promoCodePerformance"]);
  const promoRevenue =
    num(raw, ["promoRevenue", "promo.revenue"]) != null
      ? cents(num(raw, ["promoRevenue", "promo.revenue"]))
      : promos.reduce((n, p) => n + cents(num(p, REVENUE, [])), 0);
  const sources = arr(raw, ["sources", "trafficSources", "trafficSource", "referrers"]).map((s) => ({
    label: str(s, ["source", "label", "name", "key", "_id"]) || "Other",
    value: num(s, [...VIEWS, "count", "clicks", "orders", "value"], []) ?? 0,
  }));
  const topEvents = arr(raw, ["topEvents", "events"]).map((e) => ({
    id: str(e, ["eventId", "id", "_id"]),
    title: str(e, ["title", "name"]) || "Event",
    revenue: cents(num(e, REVENUE, [])),
    sold: num(e, SOLD, []) ?? 0,
  }));

  const revenue = num(raw, REVENUE);
  const sold = num(raw, SOLD);
  const views = num(raw, VIEWS);
  return {
    revenue: revenue != null ? cents(revenue) : series.reduce((n, p) => n + p.revenue, 0) || byType.reduce((n, t) => n + t.revenue, 0),
    sold: sold ?? (series.reduce((n, p) => n + p.tickets, 0) || byType.reduce((n, t) => n + t.sold, 0)),
    views: views ?? series.reduce((n, p) => n + p.views, 0),
    conversion: num(raw, ["conversion", "conversionRate"]) ?? null,
    series,
    byType: byType.sort((a, b) => b.revenue - a.revenue || b.sold - a.sold),
    promoRevenue,
    sources,
    topEvents,
  };
}

export interface DashboardData {
  events: number;
  sold: number;
  revenue: number;
  attendees: number;
  last30: { sold: number; revenue: number; views: number };
  upcoming: { id: string; title: string; sold: number; available: number }[];
}

export function parseDashboard(raw: unknown): DashboardData {
  const last = at(raw, "last30Days") ?? at(raw, "last30") ?? at(raw, "recent");
  return {
    events: num(raw, ["events", "totalEvents", "eventCount", "eventsCount"], ["totals", "summary", "stats"]) ?? 0,
    sold: num(raw, SOLD, ["totals", "summary", "stats"]) ?? 0,
    revenue: cents(num(raw, REVENUE, ["totals", "summary", "stats", "financials"])),
    attendees: num(raw, ATTENDEES, ["totals", "summary", "stats"]) ?? 0,
    last30: {
      sold: num(last, SOLD, []) ?? 0,
      revenue: cents(num(last, REVENUE, [])),
      views: num(last, VIEWS, []) ?? 0,
    },
    upcoming: arr(raw, ["upcomingEvents", "upcoming"]).map((e) => ({
      id: str(e, ["id", "eventId", "_id"]),
      title: str(e, ["title", "name"]),
      sold: num(e, SOLD, []) ?? 0,
      available: num(e, ["available", "remaining", "capacity"], []) ?? 0,
    })),
  };
}

/** YYYY-MM-DD for `daysAgo` days before today (analytics `from` / `to`). */
export function isoDay(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Saves text (the analytics CSV export) as a file download. */
export function downloadText(text: string, filename: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
