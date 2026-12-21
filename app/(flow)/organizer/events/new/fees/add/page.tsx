"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import type { DraftEvent } from "@/lib/store";
import type { CheckoutFee } from "@/lib/types";
import { uid } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { ChoicePills, StepShell } from "../../_lib/wizard-ui";
import { useDraft, WIZARD } from "../../_lib/use-draft";

/** Figma "Add Custom Fee": Fee Name, Fixed Amount / Percentage, Amount, Apply To → Save Fee. */
export default function AddFeePage() {
  return (
    <Suspense fallback={null}>
      <AddFee />
    </Suspense>
  );
}

function AddFee() {
  const editId = useSearchParams().get("edit");
  const { draft, patch, ready } = useDraft();
  const existing = editId ? draft?.fees?.find((f) => f.id === editId) : undefined;
  return (
    <StepShell back={WIZARD.fees} title={existing ? "Edit Custom Fee" : "Add Custom Fee"}>
      {ready && draft ? <FeeForm key={existing?.id ?? "new"} draft={draft} patch={patch} existing={existing} /> : <p className="text-dim">Loading…</p>}
    </StepShell>
  );
}

function FeeForm({ draft, patch, existing }: { draft: DraftEvent; patch: (p: Partial<DraftEvent>) => void; existing?: CheckoutFee }) {
  const router = useRouter();
  const toast = useToast();
  const tickets = draft.ticketTypes ?? [];
  const [name, setName] = useState(existing?.name ?? "");
  const [kind, setKind] = useState<CheckoutFee["kind"]>(existing?.kind ?? "fixed");
  const [amount, setAmount] = useState(existing ? String(existing.amount) : "");
  const [applyTo, setApplyTo] = useState<CheckoutFee["applyTo"]>(existing?.applyTo ?? "event");
  const [ticketIds, setTicketIds] = useState<string[]>(existing?.ticketIds ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = () => {
    const value = Number(amount);
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = "Enter a fee name";
    if (!amount || !Number.isFinite(value) || value <= 0) e.amount = "Enter an amount greater than 0";
    else if (kind === "percent" && value > 100) e.amount = "A percentage can't be more than 100";
    if (applyTo === "tickets" && ticketIds.length === 0) e.tickets = "Pick at least one ticket type";
    setErrors(e);
    if (Object.keys(e).length) return;

    const fee: CheckoutFee = {
      id: existing?.id ?? uid("fee"),
      name: name.trim(),
      kind,
      amount: Math.round(value * 100) / 100,
      applyTo,
      ticketIds: applyTo === "tickets" ? ticketIds : undefined,
      enabled: existing?.enabled ?? true,
    };
    const list = draft.fees ?? [];
    patch({ fees: existing ? list.map((f) => (f.id === fee.id ? fee : f)) : [...list, fee] });
    toast(existing ? "Fee updated" : "Fee added", "success");
    router.push(WIZARD.fees);
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(ev) => {
        ev.preventDefault();
        save();
      }}
    >
      <Field label="Fee Name" error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Eg Facility Fee" maxLength={40} invalid={!!errors.name} />
      </Field>

      <Field label="Calculation Type">
        <ChoicePills
          value={kind}
          onChange={setKind}
          options={[
            { value: "fixed", label: "Fixed Amount" },
            { value: "percent", label: "Percentage" },
          ]}
        />
      </Field>

      <Field label="Amount" error={errors.amount} hint={kind === "fixed" ? "Charged for every ticket in the order." : "Percentage of the ticket price."}>
        <Input
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={kind === "fixed" ? "2.50" : "5"}
          left={kind === "fixed" ? "$" : undefined}
          right={kind === "percent" ? "%" : undefined}
          invalid={!!errors.amount}
        />
      </Field>

      <Field label="Apply To" error={errors.tickets}>
        <ChoicePills
          value={applyTo}
          onChange={setApplyTo}
          options={[
            { value: "event", label: "Entire Event" },
            { value: "tickets", label: "Specific Ticket Types" },
          ]}
        />
        {applyTo === "tickets" && (
          <div className="mt-2 flex flex-col gap-3 rounded-[22px] bg-surface px-5 py-4">
            {tickets.length === 0 ? (
              <p className="text-sm text-dim">Add ticket types first to target them.</p>
            ) : (
              tickets.map((t) => (
                <Checkbox
                  key={t.id}
                  checked={ticketIds.includes(t.id)}
                  onChange={(v) => setTicketIds((ids) => (v ? [...ids, t.id] : ids.filter((x) => x !== t.id)))}
                  label={`${t.name} · $${t.price}`}
                />
              ))
            )}
          </div>
        )}
      </Field>

      <Button type="submit" variant="primary" size="lg" block className="mt-2">
        Save Fee
      </Button>
    </form>
  );
}
