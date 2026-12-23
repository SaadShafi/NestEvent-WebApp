"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import { rememberNext } from "@/lib/auth-next";
import { useNest } from "@/lib/store";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { rememberInviteAnswer } from "@/app/(flow)/events/[id]/_components/invite-response";

/** Accepts an event invite by its token (signed in), then opens the event. Signed-out visitors sign in first. */
export function AcceptEventInvite({ token }: { token: string }) {
  const router = useRouter();
  const toast = useToast();
  const signedIn = useNest((s) => !!s.user);
  const hydrated = useNest((s) => s.hydrated);
  const [error, setError] = useState<{ title: string; sub: string } | null>(null);
  const started = useRef(false);
  const here = `/events/invites/accept/${encodeURIComponent(token)}`;

  useEffect(() => {
    if (!token || !hydrated || !signedIn || started.current) return;
    started.current = true;
    api.events
      .acceptInviteToken(token)
      .then((r) => {
        rememberInviteAnswer(r.eventId, "accepted");
        toast("Invitation accepted", "success");
        router.replace(`/events/${r.eventId}`);
      })
      .catch((e) => {
        if (isApiError(e, "INVITE_NOT_FOUND")) setError({ title: "Invitation not found", sub: "This invite link isn't valid anymore. Ask the host to invite you again." });
        else if (isApiError(e, "INVITE_NOT_YOURS")) setError({ title: "Not your invitation", sub: "This invite was sent to another account. Sign in with the account it was sent to." });
        else setError({ title: "Couldn't accept the invitation", sub: errorMessage(e) });
      });
  }, [token, hydrated, signedIn, router, toast]);

  const back = signedIn ? "/dashboard" : "/";
  const missing = !token ? { title: "Invitation not found", sub: "This invitation link is incomplete." } : null;
  const shown = missing ?? error;

  return (
    <FlowPage title="Back" backHref={back} width="sm" stacked requireAuth={false}>
      {shown ? (
        <EmptyState title={shown.title} sub={shown.sub} action={<Button href={back}>Back to Home</Button>} />
      ) : hydrated && !signedIn ? (
        <EmptyState
          title="You're invited"
          sub="Sign in to accept your invitation and see the event."
          action={
            <Button
              onClick={() => {
                rememberNext(here);
                router.push("/auth/sign-in");
              }}
            >
              Sign in
            </Button>
          }
        />
      ) : (
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      )}
    </FlowPage>
  );
}
