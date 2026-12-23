"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { reviewFromApi } from "@/lib/api/mappers";
import { ago } from "@/lib/reviews";
import type { Review } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { IconUser } from "@/components/ui/icons";
import { Avatar, Spinner } from "@/components/ui/primitives";
import { StarRow } from "@/components/ui/star-row";
import { useToast } from "@/components/ui/toast";

const PAGE = 10;
const PREVIEW = 3;

interface State {
  eventId: string;
  reviews: Review[];
  avg: number;
  count: number;
  page: number;
  hasMore: boolean;
}

/**
 * The event's own reviews (GET /events/:id/reviews + /reviews/summary), shown on Event Details once the event
 * has ended. Hidden when nobody reviewed it yet. The organizer-wide "Rating & Reviews" page is separate.
 */
export function EventReviews({ eventId, canReview }: { eventId: string; canReview?: boolean }) {
  const toast = useToast();
  const [state, setState] = useState<State | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const view = state?.eventId === eventId ? state : null;

  useEffect(() => {
    let live = true;
    Promise.all([api.reviews.ofEvent(eventId, { page: 1, limit: PAGE }).catch(() => null), api.reviews.eventSummary(eventId).catch(() => null)]).then(
      ([list, summary]) => {
        if (!live) return;
        const reviews = (list?.data ?? []).map(reviewFromApi);
        const count = summary?.count ?? list?.pagination?.total ?? reviews.length;
        const avg = summary?.avg ?? (reviews.length ? reviews.reduce((n, r) => n + r.rating, 0) / reviews.length : 0);
        const totalPages = list?.pagination?.totalPages;
        setState({ eventId, reviews, avg: Math.round(avg * 10) / 10, count, page: 1, hasMore: totalPages != null ? 1 < totalPages : reviews.length >= PAGE });
      },
    );
    return () => {
      live = false;
    };
  }, [eventId]);

  const loadMore = async () => {
    if (!view || loadingMore) return;
    setLoadingMore(true);
    const next = view.page + 1;
    try {
      const res = await api.reviews.ofEvent(eventId, { page: next, limit: PAGE });
      const more = res.data.map(reviewFromApi);
      const totalPages = res.pagination?.totalPages;
      setState((s) =>
        s && s.eventId === eventId
          ? {
              ...s,
              reviews: [...s.reviews, ...more.filter((m) => !s.reviews.some((x) => x.id === m.id))],
              page: next,
              hasMore: totalPages != null ? next < totalPages : more.length >= PAGE,
            }
          : s,
      );
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setLoadingMore(false);
    }
  };

  if (!view) {
    return (
      <div className="grid place-items-center py-6">
        <Spinner />
      </div>
    );
  }
  if (view.count === 0 && view.reviews.length === 0) {
    return canReview ? (
      <section className="flex flex-col gap-3">
        <h2 className="text-[20px] font-semibold text-text">Reviews</h2>
        <p className="text-[15px] text-muted">No reviews yet. Be the first to share how it went.</p>
      </section>
    ) : null;
  }

  const shown = expanded ? view.reviews : view.reviews.slice(0, PREVIEW);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[20px] font-semibold text-text">Reviews</h2>
        <span className="flex items-center gap-3">
          <span className="text-[22px] font-semibold leading-none text-text">{view.avg.toFixed(1)}</span>
          <StarRow value={view.avg} size={16} gap="gap-1" />
          <span className="text-[14px] text-muted">
            {view.count} rating{view.count === 1 ? "" : "s"}
          </span>
        </span>
      </div>
      {shown.map((r) => (
        <article key={r.id} className="flex flex-col gap-3 rounded-[22px] bg-surface-2 px-4 py-4">
          <div className="flex items-start gap-3">
            {r.anonymous || !r.authorAvatar ? (
              <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-[#d9d9d9] text-[#8d8d8d]">
                <IconUser size={24} />
              </span>
            ) : (
              <Avatar src={r.authorAvatar} alt={r.authorName} size={42} />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-[16px] font-medium text-text">{r.anonymous ? "Anonymous User" : r.authorName}</span>
              <span className="flex items-center gap-3">
                <StarRow value={r.rating} size={13} gap="gap-0.5" />
                <span className="text-[13px] text-muted">{r.rating.toFixed(1)}</span>
              </span>
            </div>
            <span className="shrink-0 pt-1 text-[13px] text-muted">{ago(r.createdAt)}</span>
          </div>
          {r.text && <p className="text-[13px] leading-[1.6] text-text/90">{r.text}</p>}
        </article>
      ))}
      {!expanded && view.reviews.length > PREVIEW ? (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setExpanded(true)}>
          Show all reviews
        </Button>
      ) : expanded && view.hasMore ? (
        <Button variant="ghost" size="sm" className="self-start" loading={loadingMore} onClick={loadMore}>
          Load more
        </Button>
      ) : null}
    </section>
  );
}
