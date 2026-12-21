"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { eventPromos } from "@/lib/marketing";
import { useNest } from "@/lib/store";
import type { EventItem, PromoCode } from "@/lib/types";
import { uid } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/form";
import { IconCalendar } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { OpsPage, OpsTitle } from "../../_lib/ops-ui";
import { ChoicePills } from "../../../new/_lib/wizard-ui";

/** Figma "Create Promo Code": code, discount, applies to, limits, schedule → Create promo. */
export function CreatePromo({ id }: { id: string }) {
  const editId = useSearchParams().get("edit");
  return (
    <OpsPage id={id} width="md">
      {(event) => {
        const existing = editId ? eventPromos(event).find((p) => p.id === editId) : undefined;
        return <PromoForm key={existing?.id ?? "new"} event={event} existing={existing} />;
      }}
    </OpsPage>
  );
}

function PromoForm({ event, existing }: { event: EventItem; existing?: PromoCode }) {
  const router = useRouter();
  const toast = useToast();
  const updateEvent = useNest((s) => s.updateEvent);
  const today = new Date().toISOString().slice(0, 10);
  const [code, setCode] = useState(existing?.code ?? "");
  const [kind, setKind] = useState<PromoCode["kind"]>(existing?.kind ?? "percent");
  const [value, setValue] = useState(existing ? String(existing.value) : "10");
  const [appliesTo, setAppliesTo] = useState<PromoCode["appliesTo"]>(existing?.appliesTo ?? "all");
  const [ticketIds, setTicketIds] = useState<string[]>(existing?.ticketIds ?? []);
  const [usageLimit, setUsageLimit] = useState(String(existing?.usageLimit ?? 500));
  const [perUser, setPerUser] = useState(String(existing?.perUserLimit ?? 1));
  const [starts, setStarts] = useState(existing?.starts ?? today);
  // default end = event day, unless the event already started (then no end date)
  const [expires, setExpires] = useState(existing?.expires ?? (event.startDate && event.startDate >= today ? event.startDate : ""));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = () => {
    const list = eventPromos(event);
    const c = code.trim().toUpperCase();
    const v = Number(value);
    const limit = Math.floor(Number(usageLimit));
    const per = Math.floor(Number(perUser));
    const e: Record<string, string> = {};
    if (!/^[A-Z0-9]{3,20}$/.test(c)) e.code = "3–20 letters or numbers, no spaces";
    else if (list.some((p) => p.id !== existing?.id && p.code === c)) e.code = "That code already exists";
    if (!Number.isFinite(v) || v <= 0) e.value = "Enter a discount greater than 0";
    else if (kind === "percent" && v > 100) e.value = "A percentage can't be more than 100";
    if (appliesTo === "selected" && ticketIds.length === 0) e.tickets = "Pick at least one ticket type";
    if (!(limit >= 1)) e.limit = "At least 1";
    if (!(per >= 1)) e.per = "At least 1";
    else if (limit >= 1 && per > limit) e.per = "Can't be more than the usage limit";
    if (!starts) e.starts = "Pick a start date";
    if (expires && starts && expires < starts) e.expires = "Must be after the start date";
    setErrors(e);
    if (Object.keys(e).length) return;

    const promo: PromoCode = {
      ...existing,
      id: existing?.id ?? uid("promo"),
      code: c,
      kind,
      value: Math.round(v * 100) / 100,
      appliesTo,
      ticketIds: appliesTo === "selected" ? ticketIds : undefined,
      usageLimit: limit,
      perUserLimit: per,
      starts,
      expires,
      uses: existing?.uses ?? 0,
    };
    updateEvent(event.id, { promoCodes: existing ? list.map((p) => (p.id === promo.id ? promo : p)) : [promo, ...list] });
    toast(existing ? `${c} updated` : `Promo code ${c} created`, "success");
    router.push(`/organizer/events/${event.id}/promo/${promo.id}`);
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(ev) => {
        ev.preventDefault();
        save();
      }}
    >
      <OpsTitle event={event}>{existing ? "Edit Promo Code" : "Create Promo Code"}</OpsTitle>
      <Field label="Code" error={errors.code}>
        <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ""))} placeholder="NEST10" maxLength={20} className="font-mono tracking-wider" invalid={!!errors.code} />
      </Field>
      <Field label="Discount type">
        <ChoicePills
          value={kind}
          onChange={setKind}
          options={[
            { value: "percent", label: "Percentage" },
            { value: "fixed", label: "Fixed" },
          ]}
        />
      </Field>
      <Field label="Discount value" error={errors.value}>
        <Input
          type="number"
          min={0}
          step="0.01"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          left={kind === "fixed" ? "$" : undefined}
          right={kind === "percent" ? "%" : undefined}
          invalid={!!errors.value}
        />
      </Field>
      <Field label="Applies to" error={errors.tickets}>
        <ChoicePills
          value={appliesTo}
          onChange={setAppliesTo}
          options={[
            { value: "all", label: "All tickets" },
            { value: "selected", label: "Selected ticket types" },
          ]}
        />
        {appliesTo === "selected" && (
          <div className="mt-2 flex flex-col gap-3 rounded-[22px] bg-surface px-5 py-4">
            {event.ticketTypes.map((t) => (
              <Checkbox
                key={t.id}
                checked={ticketIds.includes(t.id)}
                onChange={(on) => setTicketIds((l) => (on ? [...l, t.id] : l.filter((x) => x !== t.id)))}
                label={`${t.name} · $${t.price}`}
              />
            ))}
          </div>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Usage limit" error={errors.limit}>
          <Input type="number" min={1} value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} invalid={!!errors.limit} />
        </Field>
        <Field label="Per-user limit" error={errors.per}>
          <Input type="number" min={1} value={perUser} onChange={(e) => setPerUser(e.target.value)} invalid={!!errors.per} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts" error={errors.starts}>
          <Input type="date" value={starts} onChange={(e) => setStarts(e.target.value)} className="[color-scheme:dark]" right={<IconCalendar size={18} />} />
        </Field>
        <Field label="Expires" error={errors.expires}>
          <Input type="date" value={expires} min={starts} onChange={(e) => setExpires(e.target.value)} className="[color-scheme:dark]" right={<IconCalendar size={18} />} />
        </Field>
      </div>
      <Button type="submit" size="lg" block className="mt-2">
        {existing ? "Save changes" : "Create promo"}
      </Button>
    </form>
  );
}
