"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import { promoFromApi, promoToApi } from "@/lib/api/mappers";
import type { EventItem, PromoCode } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/form";
import { IconCalendar } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { useLoad } from "../../_lib/event-ops";
import { LoadState, OpsPage, OpsTitle } from "../../_lib/ops-ui";
import { ChoicePills } from "../../../new/_lib/wizard-ui";

/** Figma "Create Promo Code": code, discount, applies to, limits, schedule → Create promo. */
export function CreatePromo({ id }: { id: string }) {
  const editId = useSearchParams().get("edit");
  return (
    <OpsPage id={id} width="md">
      {(event) => <Loader event={event} editId={editId} />}
    </OpsPage>
  );
}

/** Edit mode loads the promo code first (GET /promo-codes/:id). */
function Loader({ event, editId }: { event: EventItem; editId: string | null }) {
  const res = useLoad<PromoCode>(editId, async () => promoFromApi(await api.promoCodes.get(editId!), event.timezone));
  if (!editId) return <PromoForm key="new" event={event} />;
  if (!res.data) {
    return (
      <div className="flex flex-col gap-6">
        <OpsTitle event={event}>Edit Promo Code</OpsTitle>
        <LoadState loading={res.loading} error={res.error} onRetry={res.reload} />
      </div>
    );
  }
  return <PromoForm key={res.data.id} event={event} existing={res.data} />;
}

function PromoForm({ event, existing }: { event: EventItem; existing?: PromoCode }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const [code, setCode] = useState(existing?.code ?? "");
  const [kind, setKind] = useState<PromoCode["kind"]>(existing?.kind ?? "percent");
  const [value, setValue] = useState(existing ? String(existing.value) : "10");
  const [appliesTo, setAppliesTo] = useState<PromoCode["appliesTo"]>(existing?.appliesTo ?? "all");
  const [ticketIds, setTicketIds] = useState<string[]>(existing?.ticketIds ?? []);
  const [usageLimit, setUsageLimit] = useState(existing ? (existing.usageLimit ? String(existing.usageLimit) : "") : "500");
  const [perUser, setPerUser] = useState(existing ? (existing.perUserLimit ? String(existing.perUserLimit) : "") : "1");
  const [starts, setStarts] = useState(existing?.starts || today);
  // default end = event day, unless the event already started (then no end date)
  const [expires, setExpires] = useState(existing?.expires ?? (event.startDate && event.startDate >= today ? event.startDate : ""));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = async () => {
    const c = code.trim().toUpperCase();
    const v = Number(value);
    // an empty usage limit = unlimited
    const limit = usageLimit.trim() ? Math.floor(Number(usageLimit)) : 0;
    const per = perUser.trim() ? Math.floor(Number(perUser)) : 0;
    const e: Record<string, string> = {};
    if (!/^[A-Z0-9]{3,20}$/.test(c)) e.code = "3–20 letters or numbers, no spaces";
    if (!Number.isFinite(v) || v <= 0) e.value = "Enter a discount greater than 0";
    else if (kind === "percent" && v > 100) e.value = "A percentage can't be more than 100";
    if (appliesTo === "selected" && ticketIds.length === 0) e.tickets = "Pick at least one ticket type";
    if (usageLimit.trim() && !(limit >= 1)) e.limit = "At least 1";
    if (perUser.trim() && !(per >= 1)) e.per = "At least 1";
    else if (limit >= 1 && per > limit) e.per = "Can't be more than the usage limit";
    if (!starts) e.starts = "Pick a start date";
    if (expires && starts && expires < starts) e.expires = "Must be after the start date";
    setErrors(e);
    if (Object.keys(e).length) return;

    const promo: PromoCode = {
      ...existing,
      id: existing?.id ?? "",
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
    const body = promoToApi(promo, event.id, event.timezone);
    setBusy(true);
    try {
      let saved;
      if (existing) {
        const { eventId, ...patch } = body;
        void eventId;
        saved = await api.promoCodes.update(existing.id, patch);
      } else {
        saved = await api.promoCodes.create(event.organizationId, body);
      }
      toast(existing ? `${c} updated` : `Promo code ${c} created`, "success");
      router.push(`/organizer/events/${event.id}/promo/${saved.id}`);
    } catch (err) {
      setBusy(false);
      if (isApiError(err, "PROMO_CODE_EXISTS")) setErrors({ code: "That code already exists for this event" });
      else if (isApiError(err, "INVALID_DISCOUNT")) setErrors({ value: errorMessage(err, "A percentage can't be more than 100") });
      else toast(errorMessage(err), "error");
    }
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(ev) => {
        ev.preventDefault();
        void save();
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
          <Input type="number" min={1} value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} placeholder="Unlimited" invalid={!!errors.limit} />
        </Field>
        <Field label="Per-user limit" error={errors.per}>
          <Input type="number" min={1} value={perUser} onChange={(e) => setPerUser(e.target.value)} placeholder="Unlimited" invalid={!!errors.per} />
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
      <Button type="submit" size="lg" block className="mt-2" loading={busy}>
        {existing ? "Save changes" : "Create promo"}
      </Button>
    </form>
  );
}
