"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { IconCheckCircle } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";

const KEY = (eventId: string) => `nest.eventInvite.${eventId}`;

/** The API's viewer state doesn't say whether my invite is still pending, so the answer is remembered per browser. */
function readAnswer(eventId: string): string | null {
  try {
    return window.localStorage.getItem(KEY(eventId));
  } catch {
    return null;
  }
}
export function rememberInviteAnswer(eventId: string, status: "accepted" | "declined") {
  try {
    window.localStorage.setItem(KEY(eventId), status);
  } catch {
    /* storage unavailable */
  }
}

const noopSubscribe = () => () => {};

/**
 * "You're invited" card on an invite-only event: Accept / Decline (POST /events/:id/invites/respond {accept}).
 * Declining removes the guest's access, so the page sends them back to the dashboard.
 */
export function InviteResponse({ eventId }: { eventId: string }) {
  const router = useRouter();
  const toast = useToast();
  const stored = useSyncExternalStore(noopSubscribe, () => readAnswer(eventId), () => "ssr");
  const [answered, setAnswered] = useState<string | null>(null);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);

  if ((answered ?? stored) !== null) return null;

  const respond = async (accept: boolean) => {
    if (busy) return;
    if (!accept && !window.confirm("Decline this invitation? You won't be able to open this event anymore.")) return;
    setBusy(accept ? "accept" : "decline");
    try {
      const r = await api.events.respondInvite(eventId, accept);
      const status = r.status === "declined" ? "declined" : "accepted";
      rememberInviteAnswer(eventId, status);
      setAnswered(status);
      if (status === "accepted") toast("Invitation accepted. See you there!", "success");
      else {
        toast("Invitation declined", "success");
        router.replace("/dashboard");
      }
    } catch (e) {
      if (isApiError(e, "INVITE_NOT_FOUND")) {
        rememberInviteAnswer(eventId, "accepted");
        setAnswered("accepted");
      }
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-[22px] bg-surface-2 px-5 py-4">
      <IconCheckCircle size={28} className="shrink-0 text-accent" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-[17px] font-semibold text-text">You&apos;re invited</span>
        <span className="text-[13px] text-muted">This event is invite-only. Let the host know if you&apos;re coming.</span>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" loading={busy === "accept"} disabled={!!busy} onClick={() => respond(true)}>
          Accept
        </Button>
        <Button size="sm" variant="ghost" loading={busy === "decline"} disabled={!!busy} onClick={() => respond(false)}>
          Decline
        </Button>
      </div>
    </div>
  );
}
