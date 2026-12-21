"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useNest } from "@/lib/store";
import { cn } from "@/lib/utils";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { EventCard } from "@/components/ui/event-card";
import { Textarea } from "@/components/ui/form";
import { IconStar } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

/** "Write A Review" — event card on the left, star picker + review on the right. */
export function WriteReview({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const event = useNest((s) => s.events.find((e) => e.id === id));
  const existing = useNest((s) => s.reviews.find((r) => r.eventId === id));
  const addReview = useNest((s) => s.addReview);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState(existing?.text ?? "");

  if (!event) {
    return (
      <FlowPage title="Write A Review" backHref="/tickets" width="md">
        <EmptyState title="Event not found" action={<Button href="/tickets">My Tickets</Button>} />
      </FlowPage>
    );
  }

  const submit = () => {
    if (!rating) return toast("Tap a star to rate your experience", "error");
    addReview({ eventId: event.id, organizationId: event.organizationId, rating, text: text.trim() });
    toast("Thanks! Your review has been submitted", "success");
    router.push(`/events/${event.id}/reviews`);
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
          <Button variant="white" block size="lg" className="mt-8" onClick={submit}>
            Submit Review
          </Button>
        </div>
      </div>
    </FlowPage>
  );
}
