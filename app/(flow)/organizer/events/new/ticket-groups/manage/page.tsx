"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { IconEdit, IconTicketStar, IconTrash } from "@/components/ui/icons";
import { Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { CheckCircle, IconTile, StepShell } from "../../_lib/wizard-ui";
import { useDraft, WIZARD } from "../../_lib/use-draft";

/** Figma "Manage Group": group header, Group Tickets list, + Add Ticket, Update Group. */
export default function ManageGroupPage() {
  return (
    <Suspense fallback={null}>
      <ManageGroup />
    </Suspense>
  );
}

function ManageGroup() {
  const router = useRouter();
  const toast = useToast();
  const id = useSearchParams().get("id");
  const { draft, patch, ready } = useDraft();
  const group = draft?.ticketGroups?.find((g) => g.id === id);
  const tickets = draft?.ticketTypes ?? [];
  // edits stay local until "Update Group"
  const [ids, setIds] = useState<string[] | null>(null);
  const [picker, setPicker] = useState(false);
  const [pick, setPick] = useState<string[]>([]);

  if (!ready) return <StepShell back={WIZARD.ticketGroups} title="Manage Group"><p className="text-dim">Loading…</p></StepShell>;
  if (!group) {
    return (
      <StepShell back={WIZARD.ticketGroups} title="Manage Group">
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">This group no longer exists.</p>
        <Button variant="white" size="lg" block href={WIZARD.ticketGroups}>
          Back to Ticket Groups
        </Button>
      </StepShell>
    );
  }

  const current = (ids ?? group.ticketIds).filter((t) => tickets.some((x) => x.id === t));
  const inGroup = tickets.filter((t) => current.includes(t.id));
  const available = tickets.filter((t) => !current.includes(t.id));
  // a ticket type can belong to one group only
  const takenBy = (tid: string) => draft?.ticketGroups?.find((g) => g.id !== group.id && g.ticketIds.includes(tid));

  return (
    <StepShell back={WIZARD.ticketGroups} title="Manage Group">
      <div className="flex items-center gap-4 rounded-[24px] bg-surface-2 px-5 py-5">
        <IconTile>
          <IconTicketStar size={22} />
        </IconTile>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[18px] font-semibold text-text">{group.name}</span>
          <span className="text-sm text-muted">
            {inGroup.length} {inGroup.length === 1 ? "Ticket" : "Tickets"} · {group.visible ? "Visible" : "Hidden"}
          </span>
        </div>
        <button
          type="button"
          onClick={() => router.push(`${WIZARD.ticketGroupsAdd}?edit=${group.id}`)}
          className="grid h-9 w-9 place-items-center rounded-full bg-surface-3 text-text transition hover:bg-surface"
          aria-label="Edit group details"
        >
          <IconEdit size={15} />
        </button>
      </div>

      <div className="flex flex-col gap-1">
        <h2 className="text-[18px] font-semibold text-text">Group Tickets</h2>
        <p className="text-sm text-muted">Add or remove tickets from this group</p>
      </div>

      {inGroup.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No tickets in this group yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {inGroup.map((t) => (
            <div key={t.id} className="flex items-center gap-3 rounded-full bg-surface-2 py-3 pl-4 pr-3">
              <CheckCircle on />
              <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-text">{t.name}</span>
              <span className="text-[15px] font-semibold text-text">${t.price}</span>
              <button
                type="button"
                onClick={() => setIds(current.filter((x) => x !== t.id))}
                className="grid h-9 w-9 place-items-center rounded-full bg-danger/10 text-danger transition hover:bg-danger/20"
                aria-label={`Remove ${t.name} from group`}
              >
                <IconTrash size={15} />
              </button>
            </div>
          ))}
        </div>
      )}

      <Button
        variant="white"
        size="lg"
        block
        onClick={() => {
          if (available.length === 0) return toast(tickets.length ? "Every ticket type is already in this group" : "Add ticket types first", "info");
          setPick([]);
          setPicker(true);
        }}
      >
        + Add Ticket
      </Button>
      <Button
        variant="primary"
        size="lg"
        block
        onClick={() => {
          patch({
            ticketGroups: (draft?.ticketGroups ?? []).map((g) =>
              g.id === group.id ? { ...g, ticketIds: current } : { ...g, ticketIds: g.ticketIds.filter((t) => !current.includes(t)) },
            ),
          });
          toast("Group updated", "success");
          router.push(WIZARD.ticketGroups);
        }}
      >
        Update Group
      </Button>

      <Modal open={picker} onClose={() => setPicker(false)} title="Add Tickets">
        <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
          {available.map((t) => {
            const on = pick.includes(t.id);
            const other = takenBy(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setPick((p) => (on ? p.filter((x) => x !== t.id) : [...p, t.id]))}
                className="flex items-center gap-3 rounded-[18px] bg-surface px-4 py-3 text-left transition hover:bg-surface-3"
              >
                <CheckCircle on={on} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-medium text-text">{t.name}</span>
                  {other && <span className="text-xs text-dim">Moves out of {other.name}</span>}
                </span>
                <span className="text-sm font-semibold text-text">${t.price}</span>
              </button>
            );
          })}
        </div>
        <Button
          className="mt-5"
          block
          disabled={pick.length === 0}
          onClick={() => {
            setIds([...current, ...pick]);
            setPicker(false);
          }}
        >
          Add {pick.length || ""} {pick.length === 1 ? "Ticket" : "Tickets"}
        </Button>
      </Modal>
    </StepShell>
  );
}
