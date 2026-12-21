"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useNest } from "@/lib/store";
import type { CheckoutAnswers, EventItem } from "@/lib/types";
import { isEmail } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, PasswordInput, PhoneInput } from "@/components/ui/form";
import { Modal } from "@/components/ui/primitives";
import { QuestionField, missingAnswer } from "@/components/ui/question-field";

/** "Confirm RSVP" (Figma: View Event - Confirm RSVP) — contact capture + marketing opt-in. */
export function ConfirmRsvpModal({ event, open, onClose }: { event: EventItem; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const user = useNest((s) => s.user);
  const addRsvp = useNest((s) => s.addRsvp);
  const [email, setEmail] = useState(user?.email ?? "");
  const [dial, setDial] = useState("+1");
  const [phone, setPhone] = useState(user?.phone?.replace(/^\+\d+\s*/, "") ?? "");
  const [marketing, setMarketing] = useState(false);
  const [tried, setTried] = useState(false);
  const questions = event.questions ?? [];
  const [answers, setAnswers] = useState<CheckoutAnswers>({});

  const emailErr = !isEmail(email) ? "Enter a valid email address" : "";
  const phoneErr = phone.replace(/\D/g, "").length < 7 ? "Enter a valid phone number" : "";

  const confirm = () => {
    setTried(true);
    if (emailErr || phoneErr || questions.some((q) => missingAnswer(q, answers[q.id]))) return;
    addRsvp({
      eventId: event.id,
      email: email.trim(),
      phone: `${dial} ${phone.trim()}`,
      marketing,
      answers: questions.length ? answers : undefined,
    });
    onClose();
    router.push(`/events/${event.id}/rsvp-confirmed`);
  };

  return (
    <Modal open={open} onClose={onClose} title="Confirm RSVP">
      <div className="-mr-2 flex max-h-[70vh] flex-col gap-5 overflow-y-auto pr-2">
        <p className="-mt-2 text-sm text-muted">
          To RSVP for <span className="text-text">{event.title}</span>, your email and phone number will be shared with the organizer.
        </p>
        <Field label="Email" error={tried ? emailErr : undefined}>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter Your Email" invalid={tried && !!emailErr} />
        </Field>
        <Field label="Phone Number" error={tried ? phoneErr : undefined}>
          <PhoneInput value={phone} onChange={setPhone} dial={dial} onDialChange={setDial} />
        </Field>
        {questions.map((q) => (
          <QuestionField
            key={q.id}
            q={q}
            value={answers[q.id]}
            error={tried ? missingAnswer(q, answers[q.id]) : undefined}
            onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
          />
        ))}
        <Checkbox checked={marketing} onChange={setMarketing} label="I agree to receive marketing updates from the organizer" />
        <div className="mt-1 grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="white" onClick={confirm}>
            Confirm RSVP
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** "Cancel RSVP" (Figma: View Event - Cancel RSVP). */
export function CancelRsvpModal({ event, open, onClose }: { event: EventItem; open: boolean; onClose: () => void }) {
  const cancelRsvp = useNest((s) => s.cancelRsvp);
  return (
    <Modal open={open} onClose={onClose} hideClose className="max-w-[440px] text-center">
      <div className="flex flex-col items-center gap-3 pt-2">
        <h2 className="text-[24px] font-semibold text-text">Cancel RSVP</h2>
        <p className="text-sm text-muted">Are you sure you want to cancel your RSVP?</p>
        <div className="mt-4 grid w-full grid-cols-2 gap-3">
          <Button variant="outline" onClick={onClose}>
            No, Keep it
          </Button>
          <Button
            variant="white"
            onClick={() => {
              cancelRsvp(event.id);
              onClose();
            }}
          >
            Yes, Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** "Password Protected" (Figma: View Event - Password Protected) — unlocks the event for this guest. */
export function PasswordGateModal({ event }: { event: EventItem }) {
  const router = useRouter();
  const unlockEvent = useNest((s) => s.unlockEvent);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  const cancel = () => (window.history.length > 1 ? router.back() : router.push("/dashboard"));
  const unlock = () => {
    if (!value.trim()) return setError("Enter the event password");
    if (value.trim() !== (event.password ?? "")) return setError("Incorrect password. Please try again.");
    unlockEvent(event.id);
  };

  return (
    <Modal open onClose={cancel} title="Password Protected">
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          unlock();
        }}
      >
        <p className="-mt-2 text-sm text-muted">Enter the event password to view this event and buy tickets.</p>
        <Field label="Event Password" error={error || undefined}>
          <PasswordInput
            autoFocus
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError("");
            }}
            placeholder="Enter Password"
            invalid={!!error}
          />
        </Field>
        <div className="mt-1 grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" onClick={cancel}>
            Cancel
          </Button>
          <Button type="submit" variant="white">
            Unlock Event
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** True when the signed-in guest still has to enter the event password. */
export function useEventLocked(event: EventItem | undefined) {
  const userId = useNest((s) => s.user?.id);
  const unlocked = useNest((s) => (event ? s.unlockedEvents.includes(event.id) : false));
  return !!event && event.visibility === "password" && !!event.password && event.ownerId !== userId && !unlocked;
}
