"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { MyTeamInviteDto } from "@/lib/api/types";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { IconVerified } from "@/components/ui/icons";
import { Avatar, EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { acceptTeamInvite, teamInviteError } from "./[id]/team-invitation";

const ROLE_LABEL: Record<MyTeamInviteDto["role"], string> = { event_manager: "Event Manager", door_manager: "Door Manager" };

/**
 * O4 in-app team invitations: GET /users/me/team-invites (pending, sent to my verified email).
 * Accept → POST /team-invites/:id/accept, then my organizations reload and the joined one becomes active.
 * Decline → POST /team-invites/:id/decline. Emailed links keep working through /team/accept?token=….
 */
export function MyTeamInvitations() {
  const router = useRouter();
  const toast = useToast();
  const [list, setList] = useState<{ rows: MyTeamInviteDto[]; error?: string } | null>(null);
  const [busy, setBusy] = useState<Record<string, "accept" | "decline">>({});

  useEffect(() => {
    let live = true;
    api.teamInvites
      .mine()
      .then((rows) => live && setList({ rows }))
      .catch((e) => live && setList({ rows: [], error: errorMessage(e) }));
    return () => {
      live = false;
    };
  }, []);

  const respond = async (inv: MyTeamInviteDto, accept: boolean) => {
    if (busy[inv.id]) return;
    setBusy((b) => ({ ...b, [inv.id]: accept ? "accept" : "decline" }));
    try {
      if (accept) {
        await acceptTeamInvite(inv);
        toast(`You joined ${inv.organizationName}`, "success");
        router.push("/dashboard");
        return;
      }
      await api.teamInvites.declineById(inv.id);
      toast("Invitation declined", "info");
      setList((l) => (l ? { ...l, rows: l.rows.filter((r) => r.id !== inv.id) } : l));
    } catch (e) {
      toast(teamInviteError(e), "error");
    }
    setBusy((b) => {
      const next = { ...b };
      delete next[inv.id];
      return next;
    });
  };

  return (
    <FlowPage title="Team Invitations" backHref="/dashboard" width="md" asideClassName="md:w-auto">
      {!list ? (
        <div className="grid place-items-center py-16">
          <Spinner />
        </div>
      ) : list.rows.length === 0 ? (
        <EmptyState
          title={list.error ? "Couldn't load invitations" : "No pending invitations"}
          sub={
            list.error ??
            "Invitations an organization sends to your verified email address show up here."
          }
          action={<Button href="/dashboard">Back to Dashboard</Button>}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {list.rows.map((inv) => {
            const state = busy[inv.id];
            return (
              <div key={inv.id} className="flex flex-wrap items-center gap-4 rounded-[24px] bg-surface-2 px-5 py-4">
                <Link href={`/team-invitation/${inv.id}`} className="flex min-w-0 flex-1 items-center gap-4 hover:opacity-90">
                  <Avatar src={inv.organizationLogo} alt={inv.organizationName} size={52} />
                  <span className="flex min-w-0 flex-col">
                    <span className="flex items-center gap-1.5 truncate text-[16px] font-semibold text-text">
                      {inv.organizationName}
                      {inv.organizationVerified && <IconVerified size={16} className="shrink-0 text-accent" />}
                    </span>
                    <span className="text-[13px] text-muted">
                      Invited you as <span className="font-semibold text-accent">{ROLE_LABEL[inv.role] ?? inv.role}</span>
                      {inv.invitedByName ? ` · by ${inv.invitedByName}` : ""}
                    </span>
                    <span className="text-xs text-dim">
                      Expires {new Date(inv.expiresAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    </span>
                  </span>
                </Link>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <Button variant="outline" size="sm" className="flex-1 sm:flex-none" loading={state === "decline"} disabled={!!state} onClick={() => respond(inv, false)}>
                    Decline
                  </Button>
                  <Button size="sm" className="flex-1 sm:flex-none" loading={state === "accept"} disabled={!!state} onClick={() => respond(inv, true)}>
                    Accept
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </FlowPage>
  );
}
