"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";

/** Figma "Post successfully!": shown after publishing a post or a verified event post. */
export default function PostedPage() {
  return (
    <Suspense fallback={null}>
      <Posted />
    </Suspense>
  );
}

function Posted() {
  const id = useSearchParams().get("id");
  return (
    <FlowPage title="Back" backHref="/social" width="full">
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
        <h1 className="font-display text-[40px] font-extrabold leading-[1.05] text-text md:text-[52px]">
          Post
          <br />
          successfully!
        </h1>
        <p className="max-w-[320px] text-[15px] text-muted">Enjoy events picked based on your interests and location</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button variant="white" href="/social" className="min-w-[160px]">
            Back to Social
          </Button>
          {id && (
            <Button href={`/social/post/${id}`} className="min-w-[160px]">
              View Post
            </Button>
          )}
        </div>
      </div>
    </FlowPage>
  );
}
