"use client";

import { useMemo } from "react";
import { useNest } from "./store";
import type { Review } from "./types";

const LOREM =
  "Lorem ipsum dolor sit amet consectetur. Dictumst mattis diam laoreet ultrices quam. Lacus erat eget magna facilisis est habitasse. Dictumst mattis diam laoreet ultrices quam. Lacus erat eget magna facilisis est habitasse.";

const DAY = 86_400_000;

/** Demo reviews every organization starts with (Figma: Rating & Reviews). */
function seedReviews(organizationId: string): Review[] {
  return [5, 4, 5, 5, 4, 5].map((rating, i) => ({
    id: `${organizationId}-seed-${i}`,
    eventId: "",
    organizationId,
    authorName: "Anonymous User",
    anonymous: true,
    rating,
    text: LOREM,
    createdAt: new Date(Date.now() - (2 + i * 3) * DAY).toISOString(),
  }));
}

/** Guest-written reviews first, then the seeded ones. */
export function useOrgReviews(organizationId: string | undefined) {
  const mine = useNest((s) => s.reviews);
  return useMemo(() => {
    if (!organizationId) return { reviews: [] as Review[], average: 0 };
    const reviews = [...mine.filter((r) => r.organizationId === organizationId), ...seedReviews(organizationId)];
    const average = reviews.reduce((a, r) => a + r.rating, 0) / reviews.length;
    return { reviews, average: Math.round(average * 10) / 10 };
  }, [mine, organizationId]);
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
