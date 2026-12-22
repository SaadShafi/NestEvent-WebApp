"use client";

import { useState } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import type { EventTermsDto } from "@/lib/api/types";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { useLoad } from "../_lib/event-ops";
import { LoadState, OpsPage, OpsTitle, type OpsContext } from "../_lib/ops-ui";
import { InfoNote } from "../../new/_lib/wizard-ui";

const MAX = 20000;

/** Event terms shown at checkout (CMS-03): GET /events/:id → terms, PUT /events/:id/terms { body }. */
export function EventTermsPage({ id }: { id: string }) {
  return <OpsPage id={id} width="md">{(event, ctx) => <Terms event={event} ctx={ctx} />}</OpsPage>;
}

function Terms({ event, ctx }: { event: EventItem; ctx: OpsContext }) {
  const toast = useToast();
  // the full terms object (customized / templateVersion / updatedAt) comes with the organizer view of the event
  const res = useLoad<EventTermsDto | null>(event.id, async () => (await api.events.get(event.id)).terms ?? null);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "template" | null>(null);
  const terms = res.data;
  const body = draft ?? terms?.body ?? "";
  const closed = event.apiStatus === "cancelled" || event.apiStatus === "completed";
  const dirty = draft !== null && draft !== (terms?.body ?? "");

  if (res.loading || (res.error && !terms)) return <LoadState loading={res.loading} error={res.error} onRetry={res.reload} />;

  const save = async () => {
    if (!body.trim()) return toast("Terms can't be empty", "error");
    setBusy("save");
    try {
      const next = await api.events.setTerms(event.id, body);
      res.setData(() => next);
      setDraft(null);
      toast(`Terms saved (version ${next.version}). New buyers accept this version.`, "success");
      // terms edits bump the event version: refresh so later edits send the right one
      ctx.reload();
    } catch (e) {
      toast(isApiError(e, "EVENT_CLOSED") ? "Terms of a cancelled or finished event can't change." : errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  // GET /content/event_terms_template: start again from Nest's template
  const applyTemplate = async () => {
    setBusy("template");
    try {
      const t = await api.content.get("event_terms_template");
      if (!t.body) toast("No template is available right now", "info");
      else setDraft(t.body);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const updated = terms?.updatedAt ? new Date(terms.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null;

  return (
    <div className="flex flex-col gap-6">
      <OpsTitle event={event}>Event Terms</OpsTitle>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] bg-surface-2 px-5 py-4">
        <span className="flex flex-col">
          <span className="text-[15px] font-semibold text-text">{terms ? `Version ${terms.version}` : "No terms yet"}</span>
          <span className="text-xs text-dim">
            {terms?.customized ? "Customized" : "Nest template"}
            {updated ? ` · updated ${updated}` : ""}
          </span>
        </span>
        {!closed && (
          <Button size="sm" variant="ghost" loading={busy === "template"} onClick={() => void applyTemplate()}>
            Use Nest template
          </Button>
        )}
      </div>
      <Textarea
        value={body}
        onChange={(e) => setDraft(e.target.value)}
        max={MAX}
        disabled={closed}
        placeholder="Refund policy, entry requirements, age limits…"
        className="min-h-[360px]"
        aria-label="Event terms"
      />
      <InfoNote>Guests accept these terms at checkout. Changes apply to new buyers only; earlier buyers keep the version they accepted.</InfoNote>
      {!closed && (
        <div className="flex justify-end gap-3">
          {dirty && (
            <Button variant="ghost" onClick={() => setDraft(null)} disabled={!!busy}>
              Discard
            </Button>
          )}
          <Button onClick={() => void save()} loading={busy === "save"} disabled={!dirty || !body.trim()}>
            Save Terms
          </Button>
        </div>
      )}
    </div>
  );
}
