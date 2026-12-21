"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { EventItem, ValidityRule, ValidityType } from "@/lib/types";
import { uid } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { IconCalendar, IconClock } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { LoadState, OpsPage, OpsTitle } from "../../_lib/ops-ui";
import { ChoiceTiles, InfoNote } from "../../../new/_lib/wizard-ui";
import { useValidity, validityError } from "../ticket-validity";

/** Figma "Add Validity Rule": Ticket Type, Validity Type, Valid From / Expires At → Save Rule. */
export function AddValidityRule({ id }: { id: string }) {
  const editId = useSearchParams().get("edit");
  return (
    <OpsPage id={id} width="md">
      {(event) => <Loader event={event} editId={editId} />}
    </OpsPage>
  );
}

/** Loads the event's validity config (GET /events/:id/ticket-validity) before showing the form. */
function Loader({ event, editId }: { event: EventItem; editId: string | null }) {
  const v = useValidity(event);
  if (!v.validity) {
    return (
      <div className="flex flex-col gap-6">
        <OpsTitle event={event}>{editId ? "Edit Validity Rule" : "Add Validity Rule"}</OpsTitle>
        <LoadState loading={v.loading} error={v.error} onRetry={v.reload} />
      </div>
    );
  }
  const existing = editId ? v.validity.rules.find((r) => r.id === editId) : undefined;
  return <RuleForm key={existing?.id ?? "new"} event={event} existing={existing} validity={v.validity} save={v.save} />;
}

/** "2026-12-18T20:00" in local time for datetime-local inputs. */
const localDateTime = (date: string, time: string) => `${date}T${time}`;

type Validity = NonNullable<EventItem["validity"]>;

function RuleForm({
  event,
  existing,
  validity,
  save: put,
}: {
  event: EventItem;
  existing?: ValidityRule;
  validity: Validity;
  save: (v: Validity) => Promise<Validity>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const taken = new Set(validity.rules.filter((r) => r.id !== existing?.id).map((r) => r.ticketId));
  const options = event.ticketTypes.filter((t) => !taken.has(t.id)).map((t) => ({ value: t.id, label: t.name }));

  const [ticketId, setTicketId] = useState(existing?.ticketId ?? options[0]?.value ?? "");
  const [type, setType] = useState<ValidityType>(existing?.type ?? "datetime");
  const [from, setFrom] = useState(existing?.from ?? localDateTime(event.startDate, event.startTime));
  const [until, setUntil] = useState(existing?.until ?? localDateTime(event.endDate || event.startDate, event.endTime));
  const [hours, setHours] = useState(String(existing?.hours ?? 24));
  const [error, setError] = useState<string>();
  const back = `/organizer/events/${event.id}/validity`;

  // switching between date-time and date-only keeps the same days
  const changeType = (t: ValidityType) => {
    if (t === "date") {
      setFrom((v) => v.slice(0, 10));
      setUntil((v) => v.slice(0, 10));
    } else if (t === "datetime") {
      setFrom((v) => (v.length === 10 ? `${v}T${event.startTime}` : v));
      setUntil((v) => (v.length === 10 ? `${v}T${event.endTime}` : v));
    }
    setType(t);
    setError(undefined);
  };

  if (options.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <OpsTitle event={event}>Add Validity Rule</OpsTitle>
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">Every ticket type already has a validity rule. Edit one from the list.</p>
        <Button variant="white" size="lg" block href={back}>
          Back to Ticket Validity
        </Button>
      </div>
    );
  }

  const save = async () => {
    if (!ticketId) return setError("Pick a ticket type");
    let rule: ValidityRule;
    if (type === "duration") {
      const h = Number(hours);
      if (!Number.isFinite(h) || h <= 0) return setError("Enter how many hours the ticket stays valid");
      rule = { id: existing?.id ?? uid("vr"), ticketId, type, hours: Math.round(h) };
    } else {
      if (!from || !until) return setError("Pick both a start and an end");
      if (until < from) return setError("Expires At must be after Valid From");
      rule = { id: existing?.id ?? uid("vr"), ticketId, type, from, until };
    }
    const rules = existing ? validity.rules.map((r) => (r.id === rule.id ? rule : r)) : [...validity.rules, rule];
    setBusy(true);
    try {
      // the first rule switches validity on so it takes effect straight away
      await put({ enabled: validity.rules.length ? validity.enabled : true, rules });
      toast(existing ? "Rule updated" : "Validity rule saved", "success");
      router.push(back);
    } catch (e) {
      setError(validityError(e));
      setBusy(false);
    }
  };

  const inputType = type === "date" ? "date" : "datetime-local";

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <OpsTitle event={event}>{existing ? "Edit Validity Rule" : "Add Validity Rule"}</OpsTitle>
      <Field label="Ticket Type">
        <Select value={ticketId} onChange={(e) => setTicketId(e.target.value)} options={options} />
      </Field>
      <Field label="Validity Type">
        <ChoiceTiles
          value={type}
          onChange={changeType}
          columns={3}
          options={[
            { value: "datetime", label: "Date & Time", icon: <IconCalendar size={22} /> },
            { value: "date", label: "Date Only", icon: <IconCalendar size={22} /> },
            { value: "duration", label: "Duration", sub: "After purchase", icon: <IconClock size={22} /> },
          ]}
        />
      </Field>

      {type === "duration" ? (
        <Field label="Valid For (Hours After Purchase)">
          <Input type="number" min={1} value={hours} onChange={(e) => setHours(e.target.value)} right={<span className="text-sm">hrs</span>} />
        </Field>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Start (Valid From)">
            <Input type={inputType} value={from} onChange={(e) => setFrom(e.target.value)} className="[color-scheme:dark]" />
          </Field>
          <Field label="End (Expires At)">
            <Input type={inputType} value={until} min={from} onChange={(e) => setUntil(e.target.value)} className="[color-scheme:dark]" />
          </Field>
        </div>
      )}

      <InfoNote>
        {type === "duration"
          ? "The ticket will only be valid for this many hours after it was bought."
          : "The ticket will only be valid within the selected date and time range."}
      </InfoNote>
      {error && <p className="text-sm text-danger">{error}</p>}

      <Button type="submit" variant="primary" size="lg" block loading={busy}>
        Save Rule
      </Button>
    </form>
  );
}
