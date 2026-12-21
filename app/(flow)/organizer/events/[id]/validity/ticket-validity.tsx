"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import { validityFromApi, validityToApi } from "@/lib/api/mappers";
import { useNest } from "@/lib/store";
import { formatValidity, VALIDITY_TYPE_LABEL, validityWindow } from "@/lib/ticket-validity";
import type { EventItem, ValidityRule } from "@/lib/types";
import { Toggle } from "@/components/ui/form";
import { IconCalendar } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { useLoad } from "../_lib/event-ops";
import { LoadState, OpsPage, OpsTitle } from "../_lib/ops-ui";
import { AddButton, InfoNote, ListRow, RowActions } from "../../new/_lib/wizard-ui";

/** Figma "Ticket Validity": Enable Ticket Validity toggle, Validity Rules list, + Add Validity Rule. */
export function TicketValidityPage({ id }: { id: string }) {
  return <OpsPage id={id} width="md">{(event) => <Validity event={event} />}</OpsPage>;
}

type Validity = NonNullable<EventItem["validity"]>;

/** Readable message for a failed PUT /events/:id/ticket-validity. */
export function validityError(e: unknown) {
  if (isApiError(e, "DUPLICATE_VALIDITY_RULE")) return "Only one validity rule per ticket type";
  if (isApiError(e, "INVALID_VALIDITY")) return errorMessage(e, "Check the rule's dates or duration");
  return errorMessage(e);
}

/** GET / PUT /events/:id/ticket-validity (dates shown in the event's time zone). */
export function useValidity(event: EventItem) {
  const tz = event.timezone;
  const res = useLoad<Validity>(event.id, async () => validityFromApi(await api.events.validity(event.id), tz) ?? { enabled: false, rules: [] });
  const { setData } = res;
  const save = useCallback(
    async (next: Validity) => {
      const v = validityFromApi(await api.events.setValidity(event.id, validityToApi(next, tz)), tz) ?? next;
      setData(() => v);
      useNest.getState().upsertEvents([{ ...event, validity: v }]);
      return v;
    },
    [event, tz, setData],
  );
  return { validity: res.data, loading: res.loading, error: res.error, reload: res.reload, save };
}

export function ruleRange(rule: ValidityRule) {
  if (rule.type === "duration") return `${rule.hours ?? 0} hours after purchase`;
  const { from, until } = validityWindow(rule);
  const dateOnly = rule.type === "date";
  return `${formatValidity(from, dateOnly)} → ${formatValidity(until, dateOnly)}`;
}

function Validity({ event }: { event: EventItem }) {
  const router = useRouter();
  const toast = useToast();
  const { validity: loaded, loading, error, reload, save } = useValidity(event);
  const [busy, setBusy] = useState(false);
  const validity = loaded ?? { enabled: false, rules: [] };

  const put = async (next: Validity, done: string, tone: "success" | "info") => {
    if (busy) return;
    setBusy(true);
    try {
      await save(next);
      toast(done, tone);
    } catch (e) {
      toast(validityError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) {
    return (
      <div className="flex flex-col gap-6">
        <OpsTitle event={event}>Ticket Validity</OpsTitle>
        <LoadState loading={loading} error={error} onRetry={reload} />
      </div>
    );
  }
  const rules = validity.rules.filter((r) => event.ticketTypes.some((t) => t.id === r.ticketId));
  const nameOf = (id: string) => event.ticketTypes.find((t) => t.id === id)?.name ?? "Ticket";
  const addHref = `/organizer/events/${event.id}/validity/add`;

  return (
    <div className="flex flex-col gap-6">
      <OpsTitle event={event}>Ticket Validity</OpsTitle>

      <div className="flex items-center gap-4 rounded-[28px] bg-surface-2 px-5 py-5">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
          <IconCalendar size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-[17px] font-medium text-text">Enable Ticket Validity</span>
          <span className="text-sm text-dim">Tickets only work inside their valid window</span>
        </div>
        <Toggle
          checked={validity.enabled}
          label="Enable Ticket Validity"
          disabled={busy}
          onChange={(v) => void put({ ...validity, enabled: v }, v ? "Ticket validity on" : "Ticket validity off", v ? "success" : "info")}
        />
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-[18px] font-semibold text-text">Validity Rules</h2>
        {rules.length === 0 ? (
          <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No rules yet. Every ticket is valid for the whole event.</p>
        ) : (
          rules.map((r) => (
            <ListRow
              key={r.id}
              icon={<IconCalendar size={20} />}
              title={nameOf(r.ticketId)}
              sub={
                <>
                  <span className="block">{VALIDITY_TYPE_LABEL[r.type]}</span>
                  <span className="block text-dim">{ruleRange(r)}</span>
                </>
              }
              active={validity.enabled}
              right={
                <RowActions
                  label={`${nameOf(r.ticketId)} rule`}
                  onEdit={() => router.push(`${addHref}?edit=${r.id}`)}
                  onDelete={() => void put({ ...validity, rules: validity.rules.filter((x) => x.id !== r.id) }, "Rule removed", "info")}
                />
              }
            />
          ))
        )}
      </div>

      {!validity.enabled && rules.length > 0 && <InfoNote>Rules are saved but not applied until you turn Ticket Validity on.</InfoNote>}

      <AddButton onClick={() => router.push(addHref)}>Add Validity Rule</AddButton>
    </div>
  );
}
