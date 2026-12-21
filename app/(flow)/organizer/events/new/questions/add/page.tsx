"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import type { DraftEvent } from "@/lib/store";
import type { CheckoutQuestion, QuestionType } from "@/lib/types";
import { uid } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, Toggle } from "@/components/ui/form";
import { IconClose } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { ChoiceTiles, StepShell } from "../../_lib/wizard-ui";
import { QUESTION_TYPES } from "../../_lib/question-types";
import { useDraft, WIZARD } from "../../_lib/use-draft";

const MAX_OPTIONS = 10;

/** Figma "Add Question": Question, Question Type tiles, options (select types), Required → Save Question. */
export default function AddQuestionPage() {
  return (
    <Suspense fallback={null}>
      <AddQuestion />
    </Suspense>
  );
}

function AddQuestion() {
  const editId = useSearchParams().get("edit");
  const { draft, patch, ready } = useDraft();
  const existing = editId ? draft?.questions?.find((q) => q.id === editId) : undefined;
  return (
    <StepShell back={WIZARD.questions} title={existing ? "Edit Question" : "Add Question"}>
      {ready && draft ? <QuestionForm key={existing?.id ?? "new"} draft={draft} patch={patch} existing={existing} /> : <p className="text-dim">Loading…</p>}
    </StepShell>
  );
}

function QuestionForm({ draft, patch, existing }: { draft: DraftEvent; patch: (p: Partial<DraftEvent>) => void; existing?: CheckoutQuestion }) {
  const router = useRouter();
  const toast = useToast();
  const [label, setLabel] = useState(existing?.label ?? "");
  const [type, setType] = useState<QuestionType>(existing?.type ?? "text");
  const [options, setOptions] = useState<string[]>(existing?.options?.length ? existing.options : ["", ""]);
  const [required, setRequired] = useState(existing?.required ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const hasOptions = type === "single" || type === "multi";

  const save = () => {
    const clean = options.map((o) => o.trim()).filter(Boolean);
    const e: Record<string, string> = {};
    if (!label.trim()) e.label = "Enter the question";
    if (hasOptions && clean.length < 2) e.options = "Add at least two options";
    else if (hasOptions && new Set(clean.map((o) => o.toLowerCase())).size !== clean.length) e.options = "Options must be different";
    setErrors(e);
    if (Object.keys(e).length) return;

    const q: CheckoutQuestion = { id: existing?.id ?? uid("q"), label: label.trim(), type, options: hasOptions ? clean : undefined, required };
    const list = draft.questions ?? [];
    patch({ questions: existing ? list.map((x) => (x.id === q.id ? q : x)) : [...list, q] });
    toast(existing ? "Question updated" : "Question added", "success");
    router.push(WIZARD.questions);
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(ev) => {
        ev.preventDefault();
        save();
      }}
    >
      <Field label="Question" error={errors.label}>
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Eg How did you hear about us?" maxLength={120} invalid={!!errors.label} />
      </Field>

      <Field label="Question Type">
        <ChoiceTiles value={type} onChange={setType} options={QUESTION_TYPES} columns={4} />
      </Field>

      {hasOptions && (
        <Field label="Options" error={errors.options}>
          <div className="flex flex-col gap-3">
            {options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input
                  value={o}
                  onChange={(e) => setOptions((list) => list.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={`Option ${i + 1}`}
                  maxLength={60}
                />
                <button
                  type="button"
                  onClick={() => setOptions((list) => list.filter((_, j) => j !== i))}
                  disabled={options.length <= 1}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface text-dim transition hover:text-danger disabled:opacity-40"
                  aria-label={`Remove option ${i + 1}`}
                >
                  <IconClose size={16} />
                </button>
              </div>
            ))}
            {options.length < MAX_OPTIONS && (
              <button type="button" onClick={() => setOptions((l) => [...l, ""])} className="self-start px-1 text-sm font-semibold text-accent hover:underline">
                + Add Option
              </button>
            )}
          </div>
        </Field>
      )}

      <div className="flex items-center justify-between rounded-full bg-surface-2 px-6 py-4">
        <div className="flex flex-col">
          <span className="text-[15px] font-medium text-text">Required</span>
          <span className="text-xs text-muted">Guests must answer before they can pay.</span>
        </div>
        <Toggle checked={required} onChange={setRequired} label="Required" />
      </div>

      <Button type="submit" variant="primary" size="lg" block className="mt-2">
        Save Question
      </Button>
    </form>
  );
}
