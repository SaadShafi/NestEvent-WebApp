"use client";

import { use, useSyncExternalStore } from "react";
import { getRsvpConfirmation } from "@/lib/event-access";
import { useNest } from "@/lib/store";
import { SuccessScreen } from "@/components/shell/success-screen";
import { Button } from "@/components/ui/button";

const noSubscribe = () => () => {};

/** "RSVP Confirmed" — same layout as Checkout Successfully. Shows the confirmation message POST /orders/rsvp returned. */
export default function RsvpConfirmedPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const event = useNest((s) => s.events.find((e) => e.id === id));
  const message = useSyncExternalStore(
    noSubscribe,
    () => getRsvpConfirmation(id) ?? null,
    () => null,
  );
  return (
    <SuccessScreen
      title={
        <>
          RSVP
          <br />
          Confirmed!
        </>
      }
      sub={message ?? event?.confirmationMessage ?? (event ? `You're on the list for ${event.title}. See you at the event!` : "See you at the event!")}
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
