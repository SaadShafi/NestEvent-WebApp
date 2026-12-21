"use client";

import { useRouter } from "next/navigation";
import { useNest } from "@/lib/store";
import { formatValidity, VALIDITY_TYPE_LABEL, validityWindow } from "@/lib/ticket-validity";
import type { EventItem, ValidityRule } from "@/lib/types";
import { Toggle } from "@/components/ui/form";
import { IconCalendar } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { OpsPage, OpsTitle } from "../_lib/ops-ui";
import { AddButton, InfoNote, ListRow, RowActions } from "../../new/_lib/wizard-ui";

/** Figma "Ticket Validity": Enable Ticket Validity toggle, Validity Rules list, + Add Validity Rule. */
export function TicketValidityPage({ id }: { id: string }) {
  return <OpsPage id={id} width="md">{(event) => <Validity event={event} />}</OpsPage>;
}

export function ruleRange(rule: ValidityRule) {
  if (rule.type === "duration") return `${rule.hours ?? 0} hours after purchase`;
  const { from, until } = validityWindow(rule);
  const dateOnly = rule.type === "date";
  return `${formatValidity(from, dateOnly)} → ${formatValidity(until, dateOnly)}`;
}

function Validity({ event }: { event: EventItem }) {
  const router = useRouter();
  const toast = useToast();
  const updateEvent = useNest((s) => s.updateEvent);
  const validity = event.validity ?? { enabled: false, rules: [] };
  const rules = validity.rules.filter((r) => event.ticketTypes.some((t) => t.id === r.ticketId));
  const nameOf = (id: string) => event.ticketTypes.find((t) => t.id === id)?.name ?? "Ticket";
  const addHref = `/organizer/events/${event.id}/validity/add`;

  return (
    <div className="flex flex-col gap-6">
      <OpsTitle event={event}>Ticket Validity</OpsTitle>

      <div className="flex items-center gap-4 rounded-[28px] bg-surface-2 px-5 py-5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
          <IconCalendar size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-[17px] font-medium text-text">Enable Ticket Validity</span>
          <span className="text-sm text-dim">Tickets only work inside their valid window</span>
        </div>
        <Toggle
          checked={validity.enabled}
          label="Enable Ticket Validity"
          onChange={(v) => {
            updateEvent(event.id, { validity: { ...validity, enabled: v } });
            toast(v ? "Ticket validity on" : "Ticket validity off", v ? "success" : "info");
          }}
        />
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-[18px] font-semibold text-text">Validity Rules</h2>
        {rules.length === 0 ? (
          <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No rules yet. Every ticket is valid for the whole event.</p>
        ) : (
          rules.map((r) => (
            <ListRow
              key={r.id}
              icon={<IconCalendar size={20} />}
              title={nameOf(r.ticketId)}
              sub={
                <>
                  <span className="block">{VALIDITY_TYPE_LABEL[r.type]}</span>
                  <span className="block text-dim">{ruleRange(r)}</span>
                </>
              }
              active={validity.enabled}
              right={
                <RowActions
                  label={`${nameOf(r.ticketId)} rule`}
                  onEdit={() => router.push(`${addHref}?edit=${r.id}`)}
                  onDelete={() => {
                    updateEvent(event.id, { validity: { ...validity, rules: validity.rules.filter((x) => x.id !== r.id) } });
                    toast("Rule removed", "info");
                  }}
                />
              }
            />
          ))
        )}
      </div>

      {!validity.enabled && rules.length > 0 && <InfoNote>Rules are saved but not applied until you turn Ticket Validity on.</InfoNote>}

      <AddButton onClick={() => router.push(addHref)}>Add Validity Rule</AddButton>
    </div>
  );
}
