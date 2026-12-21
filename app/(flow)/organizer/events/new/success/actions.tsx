"use client";

import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";

export function EventSuccessActions() {
  const id = useSearchParams().get("id");
  return (
    <>
      <Button variant="white" size="lg" href={id ? `/organizer/events/${id}` : "/organizer/events"}>
        View Event
      </Button>
      <Button variant="primary" size="lg" href="/organizer/events">
        Go to My Events
      </Button>
    </>
  );
}
