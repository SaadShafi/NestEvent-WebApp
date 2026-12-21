"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import { loadMyOrganizations } from "@/lib/api/session";
import type { TeamInvitePreviewDto } from "@/lib/api/types";
import { rememberNext } from "@/lib/auth-next";
import { useNest } from "@/lib/store";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { IconGrid, IconUser } from "@/components/ui/icons";
import { NestLogo } from "@/components/ui/nest-logo";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

const ROLE_INFO = {
  door_manager: { label: "Door Manager", icon: IconGrid, perks: "Guestlist · Scanner" },
  event_manager: { label: "Event Manager", icon: IconUser, perks: "Events · Tickets · Guestlist · Analytics" },
  owner: { label: "Owner", icon: IconUser, perks: "Everything, including payouts" },
} as const;

const STATUS_TEXT: Record<Exclude<TeamInvitePreviewDto["status"], "pending">, string> = {
  accepted: "This invitation has already been used.",
  expired: "This invitation has expired. Ask the organizer to resend it.",
  revoked: "This invitation was withdrawn by the organizer.",
};

/**
 * Figma "Team Invitation": the emailed link `/team/accept?token=…` (or `/team-invitation/<token>`).
 * POST /team-invites/preview (public) → Accept = POST /team-invites/accept (signed in, same verified email).
 */
export function TeamInvitationView({ token }: { token: string }) {
  const router = useRouter();
  const toast = useToast();
  const signedIn = useNest((s) => !!s.user);
  const hydrated = useNest((s) => s.hydrated);
  const [inv, setInv] = useState<TeamInvitePreviewDto | null>(null);
  const [fetchError, setError] = useState<string | null>(null);
  const error = token ? fetchError : "This invitation link is incomplete.";
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    api.teamInvites
      .preview(token)
      .then(setInv)
      .catch((e) =>
        setError(
          isApiError(e, "VALIDATION_ERROR") || isApiError(e, "NOT_FOUND")
            ? "This invitation link isn't valid."
            : errorMessage(e), // INVITE_INVALID: "invalid or was replaced by a newer one"
        ),
      );
  }, [token]);

  const back = signedIn ? "/dashboard" : "/";

  if (!inv) {
    return (
      <FlowPage title="Back" backHref={back} width="sm" stacked requireAuth={false}>
        {error ? (
          <EmptyState title="Invitation not found" sub={error} action={<Button href={back}>Back to Home</Button>} />
        ) : (
          <div className="grid place-items-center py-16">
            <Spinner />
          </div>
        )}
      </FlowPage>
    );
  }

  const role = ROLE_INFO[inv.role] ?? ROLE_INFO.event_manager;
  const RoleIcon = role.icon;
  const here = `/team/accept?token=${encodeURIComponent(token)}`;

  const accept = async () => {
    if (!signedIn) {
      rememberNext(here);
      toast(`Sign in as ${inv.emailHint} to accept the invitation`, "info");
      router.push("/auth/sign-in");
      return;
    }
    setBusy(true);
    try {
      const res = await api.teamInvites.accept(token);
      await loadMyOrganizations();
      useNest.getState().setActiveOrg(res.organizationId);
      useNest.getState().setRole("organizer");
      toast(`You joined ${inv.organizationName}`, "success");
      router.push("/dashboard");
    } catch (e) {
      if (isApiError(e, "INVITE_EMAIL_MISMATCH")) toast(`This invitation was sent to ${inv.emailHint}. Sign in with that email to accept it.`, "error");
      else if (isApiError(e, "EMAIL_NOT_VERIFIED")) toast("Verify your email address first, then accept the invitation.", "error");
      else toast(errorMessage(e), "error");
      if (isApiError(e, "INVITE_EXPIRED") || isApiError(e, "INVITE_REVOKED") || isApiError(e, "INVITE_ALREADY_USED")) {
        api.teamInvites.preview(token).then(setInv).catch(() => {});
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <FlowPage title="Back" backHref={back} width="sm" stacked requireAuth={false}>
      <div className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-6 rounded-[32px] bg-surface-2 px-6 py-10 text-center sm:px-10">
        <NestLogo className="h-20" />
        <h1 className="font-display text-[34px] font-extrabold text-text">Team Invitation</h1>
        <p className="text-[15px] text-muted">
          You&apos;ve been invited to join <span className="font-semibold text-text">{inv.organizationName}</span> as a{" "}
          <span className="font-semibold text-accent">{role.label}</span>
        </p>

        <div className="flex w-full items-center gap-4 rounded-[24px] border border-accent bg-accent/5 px-5 py-4 text-left">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
            <RoleIcon size={22} />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-[16px] font-semibold text-text">{role.label}</span>
            <span className="text-sm text-muted">{role.perks}</span>
          </span>
        </div>

        {inv.status === "pending" ? (
          <>
            <p className="-mt-2 text-xs text-dim">
              Sent to {inv.emailHint} · expires{" "}
              {new Date(inv.expiresAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
            </p>
            <div className="grid w-full grid-cols-2 gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  toast("Invitation declined", "info");
                  router.push(back);
                }}
              >
                Decline
              </Button>
              <Button onClick={accept} loading={busy} disabled={!hydrated}>
                Accept Invite
              </Button>
            </div>
          </>
        ) : (
          <div className="flex w-full flex-col gap-3">
            <p className={inv.status === "accepted" ? "text-sm text-success" : "text-sm text-dim"}>{STATUS_TEXT[inv.status]}</p>
            <Button variant="white" href={back}>
              Back to Home
            </Button>
          </div>
        )}
      </div>
    </FlowPage>
  );
}
