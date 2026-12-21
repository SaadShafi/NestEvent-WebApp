"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import type { DraftEvent } from "@/lib/store";
import type { TicketRule } from "@/lib/types";
import { uid } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { ChoicePills, StepShell } from "../../_lib/wizard-ui";
import { createsCycle, ruleSentence } from "../../_lib/rules";
import { useDraft, WIZARD } from "../../_lib/use-draft";

/** Figma "Add Rule": Ticket Type To Be Controlled, Dependency On, Condition, Rule Preview → Save Rule. */
export default function AddRulePage() {
  return (
    <Suspense fallback={null}>
      <AddRule />
    </Suspense>
  );
}

function AddRule() {
  const editId = useSearchParams().get("edit");
  const { draft, patch, ready } = useDraft();
  const existing = editId ? draft?.ticketRules?.find((r) => r.id === editId) : undefined;
  return (
    <StepShell back={WIZARD.ticketRules} title={existing ? "Edit Rule" : "Add Rule"}>
      {ready && draft ? <RuleForm key={existing?.id ?? "new"} draft={draft} patch={patch} existing={existing} /> : <p className="text-dim">Loading…</p>}
    </StepShell>
  );
}

function RuleForm({ draft, patch, existing }: { draft: DraftEvent; patch: (p: Partial<DraftEvent>) => void; existing?: TicketRule }) {
  const router = useRouter();
  const toast = useToast();
  const tickets = draft.ticketTypes ?? [];
  const [ticketId, setTicketId] = useState(existing?.ticketId ?? tickets[1]?.id ?? "");
  const [dependsOnId, setDependsOnId] = useState(existing?.dependsOnId ?? tickets[0]?.id ?? "");
  const [condition, setCondition] = useState<TicketRule["condition"]>(existing?.condition ?? "sells-out");
  const [error, setError] = useState<string>();
  const options = tickets.map((t) => ({ value: t.id, label: t.name }));
  const controlled = tickets.find((t) => t.id === ticketId);

  if (tickets.length < 2) {
    return (
      <>
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">Add at least two ticket types to create a rule.</p>
        <Button variant="white" size="lg" block href={WIZARD.tickets}>
          Go to Ticket Types
        </Button>
      </>
    );
  }

  const save = () => {
    const others = (draft.ticketRules ?? []).filter((r) => r.id !== existing?.id);
    if (!ticketId || !dependsOnId) return setError("Pick both tickets");
    if (ticketId === dependsOnId) return setError("A ticket can't depend on itself");
    if (others.some((r) => r.ticketId === ticketId)) return setError(`${controlled?.name} already has a rule — edit that one instead`);
    if (createsCycle(others, ticketId, dependsOnId)) return setError("These tickets would wait on each other and never go on sale");
    const rule: TicketRule = { id: existing?.id ?? uid("tr"), ticketId, dependsOnId, condition, enabled: existing?.enabled ?? true };
    patch({ ticketRules: existing ? (draft.ticketRules ?? []).map((r) => (r.id === rule.id ? rule : r)) : [...others, rule] });
    toast(existing ? "Rule updated" : "Rule saved", "success");
    router.push(WIZARD.ticketRules);
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Field label="Ticket Type To Be Controlled">
        <Select
          value={ticketId}
          onChange={(e) => {
            setTicketId(e.target.value);
            setError(undefined);
          }}
          options={options}
        />
      </Field>
      <Field label="Dependency On">
        <Select
          value={dependsOnId}
          onChange={(e) => {
            setDependsOnId(e.target.value);
            setError(undefined);
          }}
          options={options}
        />
      </Field>
      <Field label="Condition">
        <ChoicePills
          value={condition}
          onChange={setCondition}
          options={[
            { value: "sells-out", label: "Sells Out" },
            { value: "limit", label: "Can't Buy Limit" },
          ]}
        />
      </Field>

      <div className="flex flex-col gap-1.5 rounded-[24px] border border-accent/40 bg-accent/5 px-5 py-4">
        <span className="text-xs font-medium uppercase tracking-wide text-accent">Rule Preview</span>
        <span className="text-[15px] font-semibold text-text">{controlled?.name ?? "Ticket"} Tickets</span>
        <span className="text-sm text-muted">{ruleSentence({ dependsOnId, condition }, tickets)}</span>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      <Button type="submit" variant="primary" size="lg" block className="mt-2">
        Save Rule
      </Button>
    </form>
  );
}
