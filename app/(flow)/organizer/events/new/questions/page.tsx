"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { AddButton, ListRow, RowActions, StepShell } from "../_lib/wizard-ui";
import { questionTypeIcon, questionTypeLabel } from "../_lib/question-types";
import { useDraft, WIZARD, wizardNav } from "../_lib/use-draft";

/** Figma "Checkout Questions": questions guests answer during checkout (feeds the guest Information step). */
export default function CheckoutQuestionsPage() {
  const router = useRouter();
  const toast = useToast();
  const { draft, patch, ready } = useDraft();
  const nav = wizardNav(WIZARD.questions, draft);
  const questions = draft?.questions ?? [];

  return (
    <StepShell
      back={nav.back}
      title={
        <>
          Checkout
          <br />
          Questions
        </>
      }
      sub={`Collect extra details from guests when they ${draft?.attendance === "rsvp" ? "RSVP" : "buy tickets"}.`}
    >
      {!ready ? (
        <p className="text-dim">Loading…</p>
      ) : questions.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No questions yet. Guests go straight to payment.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {questions.map((q) => (
            <ListRow
              key={q.id}
              icon={questionTypeIcon(q.type)}
              title={q.label}
              sub={
                <span className="flex flex-wrap items-center gap-2">
                  {questionTypeLabel(q.type)}
                  {q.options?.length ? <span className="text-dim">· {q.options.length} options</span> : null}
                  {q.required && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">Required</span>}
                </span>
              }
              right={
                <RowActions
                  label={q.label}
                  onEdit={() => router.push(`${WIZARD.questionsAdd}?edit=${q.id}`)}
                  onDelete={() => {
                    patch({ questions: questions.filter((x) => x.id !== q.id) });
                    toast("Question removed", "info");
                  }}
                />
              }
            />
          ))}
        </div>
      )}

      <AddButton onClick={() => router.push(WIZARD.questionsAdd)}>Add Question</AddButton>

      <Button variant="white" size="lg" block disabled={!ready} onClick={() => router.push(nav.next)}>
        Save &amp; Continue
      </Button>
    </StepShell>
  );
}
