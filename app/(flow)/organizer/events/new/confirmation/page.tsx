"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DraftEvent } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/form";
import { IconCheckCircle } from "@/components/ui/icons";
import { NestLogo } from "@/components/ui/nest-logo";
import { useToast } from "@/components/ui/toast";
import { StepShell } from "../_lib/wizard-ui";
import { useDraft, WIZARD, wizardNav } from "../_lib/use-draft";

/** Figma "Confirmation Message": custom text shown after a purchase / RSVP, with a live preview. */
export default function ConfirmationMessagePage() {
  const { draft, patch, ready } = useDraft();
  const nav = wizardNav(WIZARD.confirmation, draft);
  return (
    <StepShell
      back={nav.back}
      title={
        <>
          Confirmation
          <br />
          Message
        </>
      }
      sub="Set a custom message to be shown to attendees after a successful ticket purchase or RSVP."
    >
      {ready && draft ? <Form draft={draft} patch={patch} next={nav.next} /> : <p className="text-dim">Loading…</p>}
    </StepShell>
  );
}

function Form({ draft, patch, next }: { draft: DraftEvent; patch: (p: Partial<DraftEvent>) => void; next: string }) {
  const router = useRouter();
  const toast = useToast();
  const [message, setMessage] = useState(draft.confirmationMessage ?? "");
  const rsvp = draft.attendance === "rsvp";

  return (
    <>
      <Field label="Message">
        <Textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          max={1000}
          placeholder="Eg Doors open at 7:30 PM. Bring a valid ID and your QR code."
          className="min-h-[180px]"
        />
      </Field>

      <div className="flex flex-col gap-3">
        <span className="text-[13px] font-medium text-text">Preview</span>
        <div className="flex flex-col items-center gap-3 rounded-[28px] bg-surface-2 px-6 py-8 text-center">
          <NestLogo className="h-14" />
          <IconCheckCircle size={28} className="text-success" />
          <p className="font-display text-[24px] font-extrabold text-text">{rsvp ? "RSVP confirmed!" : "Thank you for your purchase!"}</p>
          <p className="max-w-sm whitespace-pre-line break-words text-sm text-muted">
            {message.trim() || "Your message will appear here."}
          </p>
        </div>
      </div>

      <Button
        variant="white"
        size="lg"
        block
        onClick={() => {
          patch({ confirmationMessage: message.trim() || undefined });
          if (message.trim()) toast("Confirmation message saved", "success");
          router.push(next);
        }}
      >
        Save Message
      </Button>
    </>
  );
}
