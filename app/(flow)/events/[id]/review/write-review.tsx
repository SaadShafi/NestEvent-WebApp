"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage, isApiError, type Dto } from "@/lib/api";
import { getEventAccess } from "@/lib/event-access";
import { ingestEvents } from "@/lib/event-sync";
import { useNest } from "@/lib/store";
import { cn } from "@/lib/utils";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { Textarea } from "@/components/ui/form";
import { IconStar } from "@/components/ui/icons";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

/** "Write A Review" — event card on the left, star picker + review on the right. */
export function WriteReview({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const event = useNest((s) => s.events.find((e) => e.id === id));
  const [state, setState] = useState<Dto.MyReviewStateDto | null>(null);
  const [missing, setMissing] = useState(false);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    if (!useNest.getState().events.some((e) => e.id === id)) {
      api.events
        .get(id, getEventAccess(id))
        .then((dto) => live && ingestEvents([dto]))
        .catch(() => live && setMissing(true));
    }
    // can this guest review (checked in, event ended) and their existing review to edit
    api.reviews
      .mine(id)
      .then((r) => {
        if (!live) return;
        setState(r);
        if (r.review) {
          setRating(r.review.rating);
          setText(r.review.text ?? "");
        }
      })
      .catch((e) => {
        if (!live) return;
        setState({ canReview: false, reason: errorMessage(e) });
      });
    return () => {
      live = false;
    };
  }, [id]);

  if (!event) {
    return (
      <FlowPage title="Write A Review" backHref="/tickets" width="md">
        {missing ? (
          <EmptyState title="Event not found" action={<Button href="/tickets">My Tickets</Button>} />
        ) : (
          <div className="grid place-items-center py-24">
            <Spinner />
          </div>
        )}
      </FlowPage>
    );
  }

  const blocked = state != null && !state.canReview && !state.review;

  const submit = async () => {
    if (!rating) return toast("Tap a star to rate your experience", "error");
    setBusy(true);
    try {
      await api.reviews.upsert(event.id, rating, text.trim() || undefined);
      toast("Thanks! Your review has been submitted", "success");
      router.push(`/events/${event.id}/reviews`);
    } catch (e) {
      if (isApiError(e, "REVIEW_NOT_ALLOWED")) toast(e.message || "You can review an event after it ends, once you've checked in.", "error");
      else toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const shown = hover || rating;

  return (
    <FlowPage title="Write A Review" width="lg" asideClassName="md:w-auto">
      <div className="flex flex-col items-center gap-12 lg:flex-row lg:items-start lg:justify-center lg:gap-24">
        <EventCard event={event} className="w-full max-w-[445px]" />
        <div className="flex w-full max-w-[445px] flex-col items-center">
          <h2 className="text-center text-[30px] font-semibold text-text">How Was Your Experience?</h2>
          <p className="mt-1 text-center text-[18px] text-dim">Your feedback helps us improve!</p>
          <div className="mt-6 flex items-center gap-3" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={rating === i}
                aria-label={`${i} star${i > 1 ? "s" : ""}`}
                onMouseEnter={() => setHover(i)}
                onClick={() => setRating(i)}
                className="transition hover:scale-110"
              >
                <IconStar size={46} className={cn(i <= shown ? "text-accent" : "text-[#8d8d8d]")} />
              </button>
            ))}
          </div>
          <Textarea
            className="mt-9 min-h-[205px] bg-surface"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write Review....."
            max={200}
          />
          {blocked && (
            <p className="mt-4 text-center text-sm text-accent">{reasonText(state?.reason)}</p>
          )}
          <Button variant="white" block size="lg" className="mt-8" onClick={submit} loading={busy} disabled={state === null || blocked}>
            Submit Review
          </Button>
        </div>
      </div>
    </FlowPage>
  );
}

/** Why the guest can't review yet (GET /events/:id/reviews/me `reason`), in words. */
function reasonText(reason?: string) {
  if (!reason) return "You can review this event after it ends, once you've checked in.";
  if (/^[A-Z_]+$/.test(reason) || /^[a-z_]+$/.test(reason)) {
    const r = reason.toLowerCase();
    if (r.includes("not_ended") || r.includes("not_over") || r.includes("upcoming")) return "You can review this event once it has ended.";
    if (r.includes("check") || r.includes("attend") || r.includes("ticket")) return "Only guests who checked in at the event can review it.";
    return r.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) + ".";
  }
  return reason;
}
