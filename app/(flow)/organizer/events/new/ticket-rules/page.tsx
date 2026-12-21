"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/form";
import { IconSettingsSliders } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { AddButton, InfoNote, ListRow, RowActions, StepShell } from "../_lib/wizard-ui";
import { ruleSentence } from "../_lib/rules";
import { useDraft, WIZARD, wizardNav } from "../_lib/use-draft";

/** Figma "Ticket Rules": Conditional Ticket Rules list with toggles, Rule Summary, Save & Continue. */
export default function TicketRulesPage() {
  const router = useRouter();
  const toast = useToast();
  const { draft, patch, ready } = useDraft();
  const nav = wizardNav(WIZARD.ticketRules, draft);
  const tickets = draft?.ticketTypes ?? [];
  const rules = (draft?.ticketRules ?? []).filter((r) => tickets.some((t) => t.id === r.ticketId) && tickets.some((t) => t.id === r.dependsOnId));
  const active = rules.filter((r) => r.enabled);
  const nameOf = (id: string) => tickets.find((t) => t.id === id)?.name ?? "Ticket";

  return (
    <StepShell
      back={nav.back}
      title={
        <>
          Conditional
          <br />
          Ticket Rules
        </>
      }
      sub="Set rules to make a ticket available based on another ticket's sales status."
    >
      {ready && tickets.length < 2 && <InfoNote>Add at least two ticket types to create a rule.</InfoNote>}

      <AddButton
        onClick={() => {
          if (tickets.length < 2) return toast("You need at least two ticket types", "info");
          router.push(WIZARD.ticketRulesAdd);
        }}
      >
        Add Rule
      </AddButton>

      {ready && rules.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="text-[17px] font-semibold text-text">Active Rules ({active.length})</h2>
          {rules.map((r) => (
            <ListRow
              key={r.id}
              icon={<IconSettingsSliders size={20} />}
              title={`${nameOf(r.ticketId)} Tickets`}
              sub={ruleSentence(r, tickets)}
              active={r.enabled}
              right={
                <>
                  <Toggle
                    checked={r.enabled}
                    label="Rule on/off"
                    onChange={(v) => patch({ ticketRules: rules.map((x) => (x.id === r.id ? { ...x, enabled: v } : x)) })}
                  />
                  <RowActions
                    label="rule"
                    onEdit={() => router.push(`${WIZARD.ticketRulesAdd}?edit=${r.id}`)}
                    onDelete={() => {
                      patch({ ticketRules: rules.filter((x) => x.id !== r.id) });
                      toast("Rule removed", "info");
                    }}
                  />
                </>
              }
            />
          ))}
        </div>
      )}

      {ready && (
        <div className="flex flex-col gap-2 rounded-[24px] bg-surface-2 px-5 py-5">
          <h3 className="text-[15px] font-semibold text-text">Rule Summary</h3>
          {active.length === 0 ? (
            <p className="text-sm text-muted">All ticket types are on sale at the same time.</p>
          ) : (
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted">
              {active.map((r) => (
                <li key={r.id}>
                  <span className="text-text">{nameOf(r.ticketId)}</span> stays locked until {nameOf(r.dependsOnId)}{" "}
                  {r.condition === "sells-out" ? "sells out" : "reaches its buy limit"}.
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Button variant="white" size="lg" block disabled={!ready} onClick={() => router.push(nav.next)}>
        Save &amp; Continue
      </Button>
    </StepShell>
  );
}
