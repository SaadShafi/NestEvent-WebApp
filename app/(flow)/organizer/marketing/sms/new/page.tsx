"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useNest } from "@/lib/store";
import type { SmsBlast } from "@/lib/types";
import { hashString } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { ChoicePills, InfoNote } from "../../../events/new/_lib/wizard-ui";
import { MarketingPage, StatGrid } from "../../_shared";

const MAX = 320;

/** Figma "SMS Blast Audience" → compose: audience, event scope, consent → Recipients / Message / Delivery → Send SMS. */
export default function CreateSmsBlastPage() {
  const router = useRouter();
  const toast = useToast();
  const allEvents = useNest((s) => s.events);
  const events = useMemo(() => allEvents.filter((e) => e.status !== "draft"), [allEvents]);
  const addSmsBlast = useNest((s) => s.addSmsBlast);
  const [step, setStep] = useState<"audience" | "compose">("audience");
  const [audience, setAudience] = useState<SmsBlast["audience"]>("current");
  const [scope, setScope] = useState<SmsBlast["scope"]>("event");
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [consentOnly, setConsentOnly] = useState(true);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string>();

  // demo audience size: attendees of the chosen event(s), fewer when only consented contacts count
  const recipients = useMemo(() => {
    const pool = (scope === "event" ? events.filter((e) => e.id === eventId) : events).reduce(
      (n, e) => n + 400 + (hashString(e.id) % 900) + e.guests,
      0,
    );
    const byAudience = audience === "both" ? pool : Math.round(pool * (audience === "current" ? 0.55 : 0.45));
    return consentOnly ? Math.round(byAudience * 0.62) : byAudience;
  }, [scope, eventId, events, audience, consentOnly]);
  const segments = Math.max(1, Math.ceil(message.length / 160));

  if (step === "audience") {
    return (
      <MarketingPage title="SMS Blast Audience" back="/organizer/marketing/sms" width="md">
        <Field label="Audience">
          <ChoicePills
            value={audience}
            onChange={setAudience}
            options={[
              { value: "current", label: "Current attendees" },
              { value: "past", label: "Past attendees" },
              { value: "both", label: "Both" },
            ]}
          />
        </Field>
        <Field label="Event scope">
          <ChoicePills
            value={scope}
            onChange={setScope}
            options={[
              { value: "event", label: "One event" },
              { value: "all", label: "All organization events" },
            ]}
          />
          {scope === "event" && (
            <div className="mt-2">
              <Select value={eventId} onChange={(e) => setEventId(e.target.value)} options={events.map((e) => ({ value: e.id, label: e.title }))} />
            </div>
          )}
        </Field>
        <Field label="Consent filter">
          <div className="rounded-[22px] bg-surface px-5 py-4">
            <Checkbox checked={consentOnly} onChange={setConsentOnly} label="Consented contacts only" />
          </div>
        </Field>
        {!consentOnly && <InfoNote tone="warn">Marketing texts to contacts who didn&apos;t opt in are usually rejected by the SMS provider.</InfoNote>}
        <Button
          size="lg"
          block
          onClick={() => {
            if (scope === "event" && !eventId) return toast("Pick an event", "error");
            setStep("compose");
          }}
        >
          Continue
        </Button>
      </MarketingPage>
    );
  }

  return (
    <MarketingPage title="Compose SMS" back="/organizer/marketing/sms" width="md">
      <StatGrid
        items={[
          { label: "Recipients", value: recipients.toLocaleString("en-US") },
          { label: "Message", value: `${segments} SMS` },
          { label: "Delivery", value: "Instant" },
          { label: "Provider", value: "NEST SMS" },
        ]}
      />
      <p className="-mt-3 text-xs text-dim">
        {recipients.toLocaleString("en-US")} {consentOnly ? "consented contacts" : "contacts"} · {audience === "both" ? "current & past" : audience} attendees ·{" "}
        <button type="button" onClick={() => setStep("audience")} className="text-accent hover:underline">
          Change audience
        </button>
      </p>
      <Field label="Title (only you see this)">
        <Input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setError(undefined);
          }}
          placeholder="Eg Doors open at 8 PM"
          maxLength={60}
        />
      </Field>
      <Field label="Message" hint="Recipients can reply STOP to opt out.">
        <Textarea
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            setError(undefined);
          }}
          max={MAX}
          placeholder="Write your message"
        />
      </Field>
      {error && <p className="text-sm text-danger">{error}</p>}
      <Button
        size="lg"
        block
        onClick={() => {
          if (!title.trim()) return setError("Add a title");
          if (message.trim().length < 5) return setError("Write a message");
          addSmsBlast({ title: title.trim(), message: message.trim(), audience, scope, eventId: scope === "event" ? eventId : undefined, consentOnly, recipients });
          toast(`SMS blast queued for ${recipients.toLocaleString("en-US")} recipients`, "success");
          router.push("/organizer/marketing/sms");
        }}
      >
        Send SMS
      </Button>
    </MarketingPage>
  );
}
