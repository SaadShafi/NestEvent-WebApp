"use client";

import { useRouter } from "next/navigation";
import { useNest } from "@/lib/store";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { IconGrid, IconUser } from "@/components/ui/icons";
import { NestLogo } from "@/components/ui/nest-logo";
import { EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

const ROLE_INFO = {
  "Door Manager": { icon: IconGrid, perks: "Guestlist · Scanner" },
  "Event Manager": { icon: IconUser, perks: "Events · Tickets · Guestlist · Analytics" },
} as const;

/** Figma "Team Invitation": who invited you, to which organization and role → Decline / Accept Invite. */
export function TeamInvitationView({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const inv = useNest((s) => s.invitations.find((x) => x.id === id));
  const org = useNest((s) => (inv ? s.organizations.find((o) => o.id === inv.organizationId) : undefined));
  const respond = useNest((s) => s.respondToInvitation);

  if (!inv) {
    return (
      <FlowPage title="Back" backHref="/dashboard" width="sm" stacked>
        <EmptyState title="Invitation not found" sub="It may have been withdrawn by the organizer." action={<Button href="/dashboard">Back to Home</Button>} />
      </FlowPage>
    );
  }

  const role = ROLE_INFO[inv.role];
  const RoleIcon = role.icon;

  return (
    <FlowPage title="Back" backHref="/dashboard" width="sm" stacked>
      <div className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-6 rounded-[32px] bg-surface-2 px-6 py-10 text-center sm:px-10">
        <NestLogo className="h-20" />
        <h1 className="font-display text-[34px] font-extrabold text-text">Team Invitation</h1>
        <p className="text-[15px] text-muted">
          <span className="font-semibold text-text">{inv.invitedBy}</span> invited you to join{" "}
          <span className="font-semibold text-text">{org?.name ?? inv.organizationName}</span> as a{" "}
          <span className="font-semibold text-accent">{inv.role}</span>
        </p>

        <div className="flex w-full items-center gap-4 rounded-[24px] border border-accent bg-accent/5 px-5 py-4 text-left">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
            <RoleIcon size={22} />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-[16px] font-semibold text-text">{inv.role}</span>
            <span className="text-sm text-muted">{role.perks}</span>
          </span>
        </div>

        {inv.status === "pending" ? (
          <div className="grid w-full grid-cols-2 gap-3">
            <Button
              variant="outline"
              onClick={() => {
                respond(inv.id, false);
                toast("Invitation declined", "info");
                router.push("/dashboard");
              }}
            >
              Decline
            </Button>
            <Button
              onClick={() => {
                respond(inv.id, true);
                toast(`You joined ${org?.name ?? inv.organizationName}`, "success");
                router.push("/organizer/events");
              }}
            >
              Accept Invite
            </Button>
          </div>
        ) : (
          <div className="flex w-full flex-col gap-3">
            <p className={inv.status === "accepted" ? "text-sm text-success" : "text-sm text-dim"}>
              {inv.status === "accepted" ? "You accepted this invitation." : "You declined this invitation."}
            </p>
            <Button variant="white" href="/dashboard">
              Back to Home
            </Button>
          </div>
        )}
      </div>
    </FlowPage>
  );
}
