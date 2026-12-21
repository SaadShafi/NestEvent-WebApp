"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { getEventAccess } from "@/lib/event-access";
import { ingestEvents } from "@/lib/event-sync";
import { ago, bucketOf, RATING_BUCKETS, useOrgReviews } from "@/lib/reviews";
import { useNest } from "@/lib/store";
import { cn } from "@/lib/utils";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { IconUser } from "@/components/ui/icons";
import { Avatar, EmptyState, Spinner } from "@/components/ui/primitives";
import { StarRow } from "@/components/ui/star-row";

/** "Rating & Reviews" for the event's organizer. Bucket cards filter the list. */
export function RatingReviews({ id }: { id: string }) {
  const event = useNest((s) => s.events.find((e) => e.id === id));
  const { reviews, average, count, loading } = useOrgReviews(event?.organizationId);
  const [bucket, setBucket] = useState<number | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (useNest.getState().events.some((e) => e.id === id)) return;
    let live = true;
    api.events
      .get(id, getEventAccess(id))
      .then((dto) => live && ingestEvents([dto]))
      .catch(() => live && setMissing(true));
    return () => {
      live = false;
    };
  }, [id]);

  if (!event) {
    return (
      <FlowPage title="Rating & Reviews" backHref="/dashboard" width="md">
        {missing ? (
          <EmptyState title="Event not found" action={<Button href="/dashboard">Back to Dashboard</Button>} />
        ) : (
          <div className="grid place-items-center py-24">
            <Spinner />
          </div>
        )}
      </FlowPage>
    );
  }

  const list = bucket == null ? reviews : reviews.filter((r) => bucketOf(r.rating) === bucket);

  return (
    <FlowPage title="Rating & Reviews" width="sm" stacked>
      <div className="mx-auto flex w-full max-w-[445px] flex-col gap-5">
        <div className="flex flex-col items-center gap-3">
          <h2 className="text-[22px] font-medium text-text">Overall Rating</h2>
          <div className="flex items-center gap-6">
            <span className="text-[64px] font-semibold leading-none text-text">{average.toFixed(1)}</span>
            <div className="flex flex-col gap-2">
              <StarRow value={average} size={26} gap="gap-1.5" />
              <span className="text-[17px] text-muted">Based On {count} Ratings</span>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-5">
          {RATING_BUCKETS.map((b) => {
            const active = bucket === b.stars;
            return (
              <button
                key={b.label}
                type="button"
                onClick={() => setBucket(active ? null : b.stars)}
                aria-pressed={active}
                className={cn(
                  "flex flex-col gap-2.5 rounded-[22px] border bg-surface-2 px-6 py-5 text-left transition hover:bg-surface",
                  active ? "border-accent" : "border-transparent",
                )}
              >
                <span className="text-[15px] font-medium text-text">{b.label}</span>
                <StarRow value={b.stars} size={22} gap="gap-2" />
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="grid place-items-center py-10">
            <Spinner />
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            title="No reviews here yet"
            sub={reviews.length ? "Pick another rating to see more reviews." : "Reviews from guests who attended will show up here."}
          />
        ) : (
          list.map((r) => (
            <article key={r.id} className="flex flex-col gap-4 rounded-[22px] bg-surface-2 px-4 py-5">
              <div className="flex items-start gap-3">
                {r.anonymous || !r.authorAvatar ? (
                  <span className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full bg-[#d9d9d9] text-[#8d8d8d]">
                    <IconUser size={26} />
                  </span>
                ) : (
                  <Avatar src={r.authorAvatar} alt={r.authorName} size={46} />
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate text-[18px] font-medium text-text">{r.anonymous ? "Anonymous User" : r.authorName}</span>
                  <span className="flex items-center gap-4">
                    <StarRow value={r.rating} size={13} gap="gap-0.5" />
                    <span className="text-[13px] text-muted">{r.rating.toFixed(1)}</span>
                  </span>
                </div>
                <span className="shrink-0 pt-1 text-[13px] text-muted">{ago(r.createdAt)}</span>
              </div>
              {r.text && <p className="text-[12.5px] leading-[1.6] text-text/90">{r.text}</p>}
            </article>
          ))
        )}
      </div>
    </FlowPage>
  );
}
