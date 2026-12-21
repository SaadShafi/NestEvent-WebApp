"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, errorMessage, fromCents, isApiError } from "@/lib/api";
import type { EventDto, SmsBlastDto, SmsBlastInput, SmsPreviewDto } from "@/lib/api/types";
import { money } from "@/lib/data";
import { useActiveOrg } from "@/lib/wallet-store";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Select, Textarea } from "@/components/ui/form";
import { Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { ChoicePills, InfoNote } from "../../../events/new/_lib/wizard-ui";
import { MarketingPage, StatGrid } from "../../_shared";

const MAX = 320;

export default function CreateSmsBlastPage() {
  return (
    <Suspense fallback={null}>
      <CreateSmsBlast />
    </Suspense>
  );
}

/**
 * Figma "SMS Blast Audience" → compose: audience, event scope → live preview (POST /sms-blasts/preview: recipients,
 * segments, spend, daily cap, balance, review rules) → POST /organizations/:orgId/sms-blasts (or PATCH with ?edit=).
 */
function CreateSmsBlast() {
  const router = useRouter();
  const toast = useToast();
  const editId = useSearchParams().get("edit");
  const { hydrated, orgId } = useActiveOrg();
  const [events, setEvents] = useState<EventDto[]>([]);
  const [editing, setEditing] = useState<SmsBlastDto | null>(null);
  const [step, setStep] = useState<"audience" | "compose">("audience");
  const [audience, setAudience] = useState<NonNullable<SmsBlastInput["audience"]>>("current");
  const [scope, setScope] = useState<NonNullable<SmsBlastInput["scope"]>>("event");
  const [eventId, setEventId] = useState("");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<SmsPreviewDto | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!orgId) return;
    api.events
      .ofOrganization(orgId, { tab: "all", limit: 100 })
      .then((r) => {
        const list = r.data.filter((e) => e.status === "published" || e.status === "completed");
        setEvents(list);
        setEventId((id) => id || list[0]?.id || "");
      })
      .catch(() => setEvents([]));
  }, [orgId]);

  useEffect(() => {
    if (!editId) return;
    api.sms
      .get(editId)
      .then((b) => {
        setEditing(b);
        setAudience(b.audience);
        setScope(b.scope);
        if (b.eventId) setEventId(b.eventId);
        setMessage(b.text ?? b.message ?? "");
        setStep("compose");
      })
      .catch((e) => toast(errorMessage(e), "error"));
  }, [editId, toast]);

  // live preview (debounced while typing)
  useEffect(() => {
    if (!orgId || (scope === "event" && !eventId)) return;
    let cancelled = false;
    const t = setTimeout(() => {
      setPreviewing(true);
      api.sms
        .preview(orgId, { scope, audience, eventId: scope === "event" ? eventId : undefined, message: message.trim() || undefined })
        .then((p) => !cancelled && setPreview(p))
        .catch(() => !cancelled && setPreview(null))
        .finally(() => !cancelled && setPreviewing(false));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [orgId, scope, eventId, audience, message]);

  if (!hydrated) return <Spinner />;
  if (!orgId) {
    return (
      <MarketingPage title="SMS Blast Audience" back="/organizer/marketing/sms" width="md">
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">Create an organization first.</p>
      </MarketingPage>
    );
  }

  const recipients = preview?.recipients ?? 0;
  const segments = preview?.segmentsPerMessage ?? Math.max(1, Math.ceil(message.length / 160));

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
              {events.length ? (
                <Select value={eventId} onChange={(e) => setEventId(e.target.value)} options={events.map((e) => ({ value: e.id, label: e.title }))} />
              ) : (
                <p className="text-sm text-dim">You have no published events yet.</p>
              )}
            </div>
          )}
        </Field>
        <Field label="Consent filter" hint="Marketing texts only go to contacts who opted in; people who replied STOP are excluded.">
          <div className="rounded-[22px] bg-surface px-5 py-4">
            <Checkbox checked onChange={() => {}} label="Consented contacts only" />
          </div>
        </Field>
        {preview && (
          <p className="-mt-3 text-xs text-dim">
            {previewing ? "Counting…" : `${preview.recipients.toLocaleString("en-US")} consenting contacts`}
            {preview.excludedNoConsent + preview.excludedSuppressed > 0 &&
              ` · ${preview.excludedNoConsent.toLocaleString("en-US")} without consent and ${preview.excludedSuppressed.toLocaleString("en-US")} opted out are excluded`}
          </p>
        )}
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

  const send = async () => {
    if (message.trim().length < 5) return setError("Write a message");
    if (preview && preview.recipients === 0) return setError("No consenting recipients for this audience");
    setBusy(true);
    try {
      const body: SmsBlastInput = { scope, audience, eventId: scope === "event" ? eventId : undefined, message: message.trim() };
      const b = editing ? await api.sms.update(editing.id, body) : await api.sms.create(orgId, body);
      toast(
        b.status === "pending_review"
          ? "SMS blast submitted for review"
          : `SMS blast ${b.status === "queued" ? "queued" : "sending"} to ${b.recipientCount.toLocaleString("en-US")} recipients`,
        "success",
      );
      router.push("/organizer/marketing/sms");
    } catch (e) {
      setError(isApiError(e, "NO_RECIPIENTS") ? "No consenting recipients for this audience" : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <MarketingPage title="Compose SMS" back="/organizer/marketing/sms" width="md">
      <StatGrid
        items={[
          { label: "Recipients", value: recipients.toLocaleString("en-US") },
          { label: "Message", value: `${segments} SMS` },
          { label: "Delivery", value: preview?.requiresReview ? "Review" : "Instant" },
          { label: "Cost", value: preview?.expectedSpend != null ? money(fromCents(preview.expectedSpend)) : "—" },
        ]}
      />
      <p className="-mt-3 text-xs text-dim">
        {recipients.toLocaleString("en-US")} consented contacts · {audience === "both" ? "current & past" : audience} attendees ·{" "}
        <button type="button" onClick={() => setStep("audience")} className="text-accent hover:underline">
          Change audience
        </button>
      </p>
      <Field label="Message" hint="Recipients can reply STOP to opt out.">
        <Textarea
          value={message}
          onChange={(e) => {
            setMessage(e.target.value.slice(0, MAX));
            setError(undefined);
          }}
          max={MAX}
          placeholder="Write your message"
        />
      </Field>
      {preview && (
        <>
          {preview.senderBlocked && <InfoNote tone="warn">SMS sending is blocked for this organization. Contact support.</InfoNote>}
          {preview.sufficientBalance === false && (
            <InfoNote tone="warn">
              {preview.topUpHint ?? `Your marketing balance (${money(fromCents(preview.marketingBalance))}) doesn't cover this blast.`}{" "}
              <Link href="/organizer/wallet/select-card" className="underline">
                Top up
              </Link>
            </InfoNote>
          )}
          {preview.withinDailyCap === false && (
            <InfoNote tone="warn">
              This blast is over today&apos;s limit: {preview.segmentsRemainingToday.toLocaleString("en-US")} of {preview.dailySegmentCap.toLocaleString("en-US")} SMS
              segments left until {new Date(preview.capResetsAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.
            </InfoNote>
          )}
          {preview.requiresReview && (
            <InfoNote>
              Nest reviews this blast before it goes out{preview.reviewDetails?.length ? `: ${preview.reviewDetails.join(" · ")}` : "."}
            </InfoNote>
          )}
        </>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      <Button size="lg" block onClick={send} loading={busy} disabled={preview?.senderBlocked || (!!preview && preview.recipients === 0)}>
        {editing ? "Save changes" : "Send SMS"}
      </Button>
    </MarketingPage>
  );
}
