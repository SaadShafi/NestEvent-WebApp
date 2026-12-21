"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage, type Dto } from "@/lib/api";
import { setTrackingRef } from "@/lib/event-access";
import { Button } from "@/components/ui/button";
import { EmptyState, Spinner } from "@/components/ui/primitives";

/** One POST /tracking/clicks per slug+ref per page load (React dev mode runs effects twice). */
const clicks = new Map<string, Promise<Dto.RecordClickResultDto>>();

export function TrackingLanding({ slug, refCode }: { slug: string; refCode?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const k = `${slug}|${refCode ?? ""}`;
    if (!clicks.has(k)) clicks.set(k, api.trackingLinks.recordClick(slug, refCode));
    clicks
      .get(k)!
      .then((r) => {
        if (!live) return;
        if (!r.eventId) return setError("This event link is no longer available.");
        // ref is null when the link is inactive: open the event without attribution
        setTrackingRef(r.eventId, r.ref);
        router.replace(`/events/${r.eventId}`);
      })
      .catch((e) => {
        clicks.delete(k);
        if (live) setError(errorMessage(e, "This event link is no longer available."));
      });
    return () => {
      live = false;
    };
  }, [slug, refCode, router]);

  if (error) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <EmptyState title="Event not found" sub={error} action={<Button href="/dashboard">Explore events</Button>} />
      </div>
    );
  }
  return (
    <div className="grid min-h-screen place-items-center text-dim">
      <Spinner />
    </div>
  );
}
