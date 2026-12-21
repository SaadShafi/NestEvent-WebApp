"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorMessage, isApiError, uploadFile } from "@/lib/api";
import { orderFromApi } from "@/lib/api/mappers";
import { answersToApi, fileKeyOf } from "@/lib/checkout";
import { getEventAccess, getTrackingRef, setEventAccess, setRsvpConfirmation } from "@/lib/event-access";
import { useNest } from "@/lib/store";
import type { CheckoutAnswers, EventItem, Order } from "@/lib/types";
import { isEmail } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, PasswordInput, PhoneInput } from "@/components/ui/form";
import { Modal } from "@/components/ui/primitives";
import { QuestionField, missingAnswer } from "@/components/ui/question-field";
import { useToast } from "@/components/ui/toast";

/** "Confirm RSVP" (Figma: View Event - Confirm RSVP) — contact capture + marketing opt-in. */
export function ConfirmRsvpModal({ event, open, onClose }: { event: EventItem; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const user = useNest((s) => s.user);
  const [email, setEmail] = useState(user?.email ?? "");
  const [dial, setDial] = useState(() => user?.phone?.match(/^\+\d{1,3}(?=\s)/)?.[0] ?? "+1");
  const [phone, setPhone] = useState(user?.phone?.replace(/^\+\d+\s*/, "") ?? "");
  const [marketing, setMarketing] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const questions = event.questions ?? [];
  const [answers, setAnswers] = useState<CheckoutAnswers>({});
  const [uploads, setUploads] = useState(0);

  // file questions: upload now (purpose checkout_upload) and keep the key next to the file name
  const upload = async (qid: string, file: File) => {
    setUploads((n) => n + 1);
    try {
      const res = await uploadFile(file, "checkout_upload");
      setAnswers((a) => ({ ...a, [qid]: file.name, [fileKeyOf(qid)]: res.key }));
    } finally {
      setUploads((n) => n - 1);
    }
  };

  const emailErr = !isEmail(email) ? "Enter a valid email address" : "";
  const phoneErr = phone.replace(/\D/g, "").length < 7 ? "Enter a valid phone number" : "";

  const confirm = async () => {
    setTried(true);
    if (emailErr || phoneErr || questions.some((q) => missingAnswer(q, answers[q.id]))) return;
    setBusy(true);
    try {
      const res = await api.orders.rsvp(
        {
          eventId: event.id,
          contact: { email: email.trim(), phone: `${dial}${phone.replace(/\D/g, "")}`, marketingConsent: marketing },
          answers: questions.length ? answersToApi(questions, answers) : undefined,
          trackingRef: getTrackingRef(event.id),
          acceptedTermsVersion: event.terms?.version,
        },
        getEventAccess(event.id),
      );
      useNest.getState().upsertOrders([orderFromApi(res.order)]);
      setRsvpConfirmation(event.id, res.confirmationMessage ?? res.order.confirmationMessage ?? event.confirmationMessage);
      if (res.alreadyRegistered) toast("You're already on the list for this event", "info");
      onClose();
      router.push(`/events/${event.id}/rsvp-confirmed`);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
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
            onFile={q.type === "file" ? (f) => upload(q.id, f) : undefined}
          />
        ))}
        <Checkbox checked={marketing} onChange={setMarketing} label="I agree to receive marketing updates from the organizer" />
        <div className="mt-1 grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="white" onClick={confirm} loading={busy} disabled={uploads > 0}>
            Confirm RSVP
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** "Cancel RSVP" (Figma: View Event - Cancel RSVP) — POST /orders/:id/cancel on the RSVP order. */
export function CancelRsvpModal({ order, open, onClose }: { order: Order | undefined; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const cancel = async () => {
    if (!order) return onClose();
    setBusy(true);
    try {
      await api.orders.cancel(order.id);
      useNest.getState().upsertOrders([{ ...order, status: "cancelled" }]);
      toast("Your RSVP has been cancelled", "success");
      onClose();
    } catch (e) {
      if (isApiError(e, "RSVP_CANCEL_CLOSED")) toast("This event has already started, so the RSVP can't be cancelled.", "error");
      else if (isApiError(e, "TICKET_ALREADY_USED")) toast("You've already checked in, so this RSVP can't be cancelled.", "error");
      else toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} hideClose className="max-w-[440px] text-center">
      <div className="flex flex-col items-center gap-3 pt-2">
        <h2 className="text-[24px] font-semibold text-text">Cancel RSVP</h2>
        <p className="text-sm text-muted">Are you sure you want to cancel your RSVP?</p>
        <div className="mt-4 grid w-full grid-cols-2 gap-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            No, Keep it
          </Button>
          <Button variant="white" onClick={cancel} loading={busy}>
            Yes, Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * "Password Protected" (Figma: View Event - Password Protected) — POST /events/:id/unlock; the 6 h access
 * token is kept for this tab (lib/event-access) and sent with later event / quote / order calls.
 */
export function PasswordGateModal({ eventId, onUnlocked }: { eventId: string; onUnlocked: () => void }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const cancel = () => (window.history.length > 1 ? router.back() : router.push("/dashboard"));
  const unlock = async () => {
    if (!value.trim()) return setError("Enter the event password");
    setBusy(true);
    try {
      const res = await api.events.unlock(eventId, value);
      setEventAccess(eventId, res.accessToken, res.expiresAt);
      useNest.getState().unlockEvent(eventId);
      onUnlocked();
    } catch (e) {
      setError(isApiError(e, "WRONG_EVENT_PASSWORD") ? "Incorrect password. Please try again." : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={cancel} title="Password Protected">
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void unlock();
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
          <Button type="button" variant="outline" onClick={cancel} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="white" loading={busy}>
            Unlock Event
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** True while a password-protected event hasn't been unlocked (API `unlocked: false` and no access token kept for this tab). */
export function useEventLocked(event: EventItem | undefined) {
  // re-render after PasswordGateModal stores the token (it also marks the event in store.unlockedEvents)
  useNest((s) => (event ? s.unlockedEvents.includes(event.id) : false));
  return !!event && event.visibility === "password" && event.unlocked === false && !getEventAccess(event.id);
}
