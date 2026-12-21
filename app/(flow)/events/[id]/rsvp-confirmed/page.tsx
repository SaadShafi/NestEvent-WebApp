"use client";

import { use } from "react";
import { useNest } from "@/lib/store";
import { SuccessScreen } from "@/components/shell/success-screen";
import { Button } from "@/components/ui/button";

/** "RSVP Confirmed" — same layout as Checkout Successfully. */
export default function RsvpConfirmedPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const event = useNest((s) => s.events.find((e) => e.id === id));
  return (
    <SuccessScreen
      title={
        <>
          RSVP
          <br />
          Confirmed!
        </>
      }
      sub={event?.confirmationMessage ?? (event ? `You're on the list for ${event.title}. See you at the event!` : "See you at the event!")}
      actions={
        <>
          <Button variant="white" href="/dashboard">
            Back to Home
          </Button>
          <Button href={`/events/${id}`}>View Event</Button>
        </>
      }
    />
  );
}
