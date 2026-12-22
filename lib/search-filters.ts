/**
 * Search › Filter (BUG-05, BUG-06): one place that turns the Filter screen into URL params, the URL into the
 * GET /events query, and the URL into the "applied" label, so the label always matches the request.
 *
 * Rules
 * - Price and distance sliders start at their full range; a full range means "not set" and is not sent.
 * - Distance needs coordinates (the filter Location, else the header location). Without them it is never sent.
 */
import type { EventListQuery } from "@/lib/api/endpoints";

export const PRICE_RANGE: [number, number] = [0, 500];
export const DISTANCE_RANGE: [number, number] = [0, 500];
/** The API's largest radius (GET /events radiusKm ≤ 500). */
export const MAX_RADIUS_KM = 500;

export interface FilterLocation {
  address: string;
  lat?: number;
  lng?: number;
}

export interface FilterState {
  category: string;
  location: FilterLocation | null;
  date: string;
  price: [number, number];
  distance: [number, number];
}

/** What is actually applied, parsed and validated from the URL. */
export interface AppliedFilters {
  loc?: string;
  date?: string;
  /** Dollars; a side is missing when it is at the end of the range. */
  price?: { min?: number; max?: number };
  geo?: { lat: number; lng: number; minKm?: number; maxKm?: number };
}

const num = (v: string | null) => (v != null && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
const clamp = (n: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, n));
const hasGeo = (l: FilterLocation | null | undefined): l is FilterLocation & { lat: number; lng: number } =>
  !!l && typeof l.lat === "number" && typeof l.lng === "number" && Number.isFinite(l.lat) && Number.isFinite(l.lng);

/** Filter screen state from the URL ("Edit" restores the applied values); the header location fills an empty Location. */
export function stateFromParams(p: URLSearchParams, header?: FilterLocation | null): FilterState {
  const address = p.get("loc")?.trim();
  const lat = num(p.get("lat"));
  const lng = num(p.get("lng"));
  const location: FilterLocation | null = address ? { address, lat, lng } : header?.address ? { ...header } : null;
  const price: [number, number] = [clamp(num(p.get("min")) ?? PRICE_RANGE[0], PRICE_RANGE), clamp(num(p.get("max")) ?? PRICE_RANGE[1], PRICE_RANGE)];
  const distance: [number, number] = [
    clamp(num(p.get("dmin")) ?? DISTANCE_RANGE[0], DISTANCE_RANGE),
    clamp(num(p.get("dist")) ?? DISTANCE_RANGE[1], DISTANCE_RANGE),
  ];
  return { category: p.get("category") ?? "events", location, date: p.get("date") ?? "", price, distance };
}

/** URL params for Apply Filter: only what was changed from the defaults. */
export function paramsFromState(s: FilterState, q?: string | null): URLSearchParams {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  p.set("results", "1");
  p.set("category", s.category);
  const loc = s.location?.address?.trim();
  if (loc) p.set("loc", loc);
  if (hasGeo(s.location)) {
    p.set("lat", String(s.location.lat));
    p.set("lng", String(s.location.lng));
  }
  if (s.date) p.set("date", s.date);
  if (s.price[0] > PRICE_RANGE[0]) p.set("min", String(s.price[0]));
  if (s.price[1] < PRICE_RANGE[1]) p.set("max", String(s.price[1]));
  if (hasGeo(s.location)) {
    if (s.distance[0] > DISTANCE_RANGE[0]) p.set("dmin", String(s.distance[0]));
    if (s.distance[1] < DISTANCE_RANGE[1]) p.set("dist", String(s.distance[1]));
  }
  return p;
}

/** The filters the URL really applies (invalid or full-range values are dropped). */
export function appliedFromParams(p: URLSearchParams): AppliedFilters {
  const out: AppliedFilters = {};
  const loc = p.get("loc")?.trim();
  if (loc) out.loc = loc;
  const date = p.get("date");
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) out.date = date;

  let min = num(p.get("min"));
  let max = num(p.get("max"));
  if (min !== undefined && min <= PRICE_RANGE[0]) min = undefined;
  if (max !== undefined && max >= PRICE_RANGE[1]) max = undefined;
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
  if (min !== undefined || max !== undefined) out.price = { ...(min !== undefined && { min }), ...(max !== undefined && { max }) };

  const lat = num(p.get("lat"));
  const lng = num(p.get("lng"));
  if (lat !== undefined && lng !== undefined && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    let minKm = num(p.get("dmin"));
    let maxKm = num(p.get("dist"));
    if (minKm !== undefined && minKm <= 0) minKm = undefined;
    if (maxKm !== undefined && (maxKm >= DISTANCE_RANGE[1] || maxKm <= 0)) maxKm = undefined;
    if (minKm !== undefined && minKm >= MAX_RADIUS_KM) minKm = undefined;
    if (minKm !== undefined && maxKm !== undefined && minKm >= maxKm) minKm = undefined;
    if (minKm !== undefined || maxKm !== undefined) out.geo = { lat, lng, ...(minKm !== undefined && { minKm }), ...(maxKm !== undefined && { maxKm }) };
  }
  return out;
}

const cents = (dollars: number) => Math.round(dollars * 100);

/** GET /events params for the applied filters. */
export function eventQuery(a: AppliedFilters): EventListQuery {
  const q: EventListQuery = {};
  if (a.price?.min !== undefined) q.priceMin = cents(a.price.min);
  if (a.price?.max !== undefined) q.priceMax = cents(a.price.max);
  if (a.date) q.date = a.date;
  if (a.geo) {
    q.lat = a.geo.lat;
    q.lng = a.geo.lng;
    // a minimum alone still needs an outer radius for the API
    q.radiusKm = Math.min(MAX_RADIUS_KM, a.geo.maxKm ?? MAX_RADIUS_KM);
    if (a.geo.minKm !== undefined) q.radiusMinKm = a.geo.minKm;
  } else if (a.loc) {
    q.city = a.loc.split(",")[0].trim();
  }
  return q;
}

const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** "Lahore · Jan 5 · $20–$100 · 10–40 km" — built from the applied filters only. */
export function filterSummary(a: AppliedFilters): string {
  const parts: string[] = [];
  if (a.loc) parts.push(a.loc);
  if (a.date) parts.push(new Date(`${a.date}T00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
  if (a.price) {
    const { min, max } = a.price;
    parts.push(min !== undefined && max !== undefined ? `${money(min)}–${money(max)}` : min !== undefined ? `${money(min)}+` : `Up to ${money(max!)}`);
  }
  if (a.geo) {
    const { minKm, maxKm } = a.geo;
    parts.push(minKm !== undefined && maxKm !== undefined ? `${minKm}–${maxKm} km` : minKm !== undefined ? `${minKm}+ km` : `Within ${maxKm} km`);
  }
  return parts.join(" · ");
}

export const hasFilters = (a: AppliedFilters) => Object.keys(a).length > 0;
