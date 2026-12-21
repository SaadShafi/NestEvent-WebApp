import { Suspense } from "react";
import { SuccessScreen } from "@/components/shell/success-screen";
import { EventSuccessActions } from "./actions";

export default async function EventPublishedPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  // POST /events/:id/publish returns `pending_review` when the admin's event review policy is on
  const inReview = (await searchParams).status === "pending_review";
  return (
    <SuccessScreen
      title={
        inReview ? (
          <>
            Event Sent
            <br />
            For Review
          </>
        ) : (
          <>
            Event Published
            <br />
            Successfully
          </>
        )
      }
      sub={inReview ? "Your event is in review. It goes live as soon as it is approved." : "Your event is live and visible to guests."}
      actions={
        <Suspense fallback={null}>
          <EventSuccessActions />
        </Suspense>
      }
    />
  );
}
