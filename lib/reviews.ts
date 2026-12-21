"use client";

import { useEffect, useState } from "react";
import { api } from "./api";
import { reviewFromApi } from "./api/mappers";
import type { Review } from "./types";

interface OrgReviews {
  key: string;
  reviews: Review[];
  average: number;
  count: number;
}

/**
 * An organization's reviews (GET /organizations/:id/reviews, newest first) and its rating summary
 * (GET /organizations/:id/reviews/summary). `loading` is true until both answered.
 */
export function useOrgReviews(organizationId: string | undefined) {
  const [res, setRes] = useState<OrgReviews | null>(null);
  useEffect(() => {
    if (!organizationId) return;
    let live = true;
    Promise.all([
      api.reviews.ofOrganization(organizationId, { limit: 100 }).catch(() => ({ data: [] })),
      api.reviews.orgSummary(organizationId).catch(() => null),
    ]).then(([list, summary]) => {
      if (!live) return;
      const reviews = list.data.map(reviewFromApi);
      const avg = summary?.avg ?? (reviews.length ? reviews.reduce((n, r) => n + r.rating, 0) / reviews.length : 0);
      setRes({ key: organizationId, reviews, average: Math.round(avg * 10) / 10, count: summary?.count ?? reviews.length });
    });
    return () => {
      live = false;
    };
  }, [organizationId]);
  const hit = res && res.key === organizationId ? res : null;
  return { reviews: hit?.reviews ?? [], average: hit?.average ?? 0, count: hit?.count ?? 0, loading: !!organizationId && !hit };
}

/** Rating buckets shown as cards on Rating & Reviews (Figma repeats "Acceptable" — 3★ is "Average" here). */
export const RATING_BUCKETS = [
  { label: "Excellent", stars: 5 },
  { label: "Good", stars: 4.5 },
  { label: "Acceptable", stars: 4 },
  { label: "Average", stars: 3 },
  { label: "Improvement needed", stars: 2 },
  { label: "Significant Improvement", stars: 1 },
] as const;

export function bucketOf(rating: number) {
  if (rating >= 5) return 5;
  if (rating >= 4.5) return 4.5;
  if (rating >= 4) return 4;
  if (rating >= 3) return 3;
  if (rating >= 2) return 2;
  return 1;
}

/** "Just now", "5 min ago", "3 hours ago", "2 days ago". */
export function ago(iso: string) {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h > 1 ? "s" : ""} ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} day${d > 1 ? "s" : ""} ago`;
  const mo = Math.floor(d / 30);
  return `${mo} month${mo > 1 ? "s" : ""} ago`;
}
