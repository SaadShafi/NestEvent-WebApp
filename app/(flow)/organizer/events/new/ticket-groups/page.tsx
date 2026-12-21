"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { IconEye, IconEyeOff, IconTicketStar } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { AddButton, ListRow, RowActions, StepShell } from "../_lib/wizard-ui";
import { useDraft, WIZARD, wizardNav } from "../_lib/use-draft";

/** Ticket Groups step: bundle ticket types (e.g. VIP Experience → VIP, VIP – Plus, VIP – Backstage). */
export default function TicketGroupsPage() {
  const router = useRouter();
  const toast = useToast();
  const { draft, patch, ready } = useDraft();
  const nav = wizardNav(WIZARD.ticketGroups, draft);
  const groups = draft?.ticketGroups ?? [];

  return (
    <StepShell back={nav.back} title="Ticket Groups" sub="Group related ticket types so guests see them together on the event page and at checkout. Optional.">
      {!ready ? (
        <p className="text-dim">Loading…</p>
      ) : groups.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No groups yet. Tickets are shown one by one.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((g) => (
            <ListRow
              key={g.id}
              icon={<IconTicketStar size={20} />}
              title={g.name}
              sub={
                <span className="flex items-center gap-2">
                  {g.ticketIds.length} {g.ticketIds.length === 1 ? "Ticket" : "Tickets"}
                  <span className="inline-flex items-center gap-1 text-dim">
                    · {g.visible ? <IconEye size={13} /> : <IconEyeOff size={13} />} {g.visible ? "Visible" : "Hidden"}
                  </span>
                </span>
              }
              right={
                <RowActions
                  label={g.name}
                  onEdit={() => router.push(`${WIZARD.ticketGroupsManage}?id=${g.id}`)}
                  onDelete={() => {
                    patch({ ticketGroups: groups.filter((x) => x.id !== g.id) });
                    toast(`${g.name} removed`, "info");
                  }}
                />
              }
            />
          ))}
        </div>
      )}

      <AddButton onClick={() => router.push(WIZARD.ticketGroupsAdd)}>Create Ticket Group</AddButton>

      <Button variant="white" size="lg" block disabled={!ready} onClick={() => router.push(nav.next)}>
        Save &amp; Continue
      </Button>
    </StepShell>
  );
}
