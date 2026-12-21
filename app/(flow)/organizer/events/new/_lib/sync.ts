"use client";

/**
 * Wizard draft ⇄ Nest API.
 *
 * The wizard keeps editing the local zustand draft (`useNest().draft`). `saveDraft()` persists it:
 * the first save creates the event (POST /events, initial ticket types included) and swaps the
 * draft id for the server id; later saves PATCH /events/:id with the last seen `version` and then
 * diff every sub-resource against the server copy (ticket types, rules, groups, custom fees,
 * checkout questions, invites). Local ids ("tt-…", "fee-…") are replaced by server ids afterwards,
 * so a draft can be resumed at any step and saved again.
 */
import { api, isApiError, type Dto } from "@/lib/api";
import {
  eventFromApi,
  eventToApi,
  feeFromApi,
  feeToApi,
  groupToApi,
  questionFromApi,
  questionToApi,
  ruleFromApi,
  ruleToApi,
  ticketTypeFromApi,
  ticketTypeToApi,
} from "@/lib/api/mappers";
import { loadTaxonomy, orgRole, taxonomyKey, taxonomyLabel } from "@/lib/api/session";
import { uploadFile } from "@/lib/api/endpoints";
import { useNest, type DraftEvent } from "@/lib/store";
import type { EventItem, TicketType } from "@/lib/types";

type EventDto = Dto.EventDto;

/** Server ids are 24-char hex (MongoDB ObjectIds); wizard-local ids look like "tt-abc123". */
export const isServerId = (id?: string | null): id is string => !!id && /^[a-f0-9]{24}$/i.test(id);

/** Id of the server copy of this draft, or null while it only exists in the browser. */
export const savedId = (d: Pick<DraftEvent, "id"> | null | undefined) => (d && isServerId(d.id) ? d.id : null);

/** Editing an event that already went live / to review (vs. creating or resuming a draft). */
export const isEditingLive = (d: Pick<DraftEvent, "apiStatus"> | null | undefined) =>
  !!d?.apiStatus && d.apiStatus !== "draft";

/** Organizations where the signed-in user may create / edit events. */
export function manageableOrgIds() {
  return useNest
    .getState()
    .myOrgs.filter((o) => o.role === "owner" || o.role === "event_manager")
    .map((o) => o.id);
}

export const canManageOrg = (orgId?: string) => {
  const r = orgRole(orgId);
  return r === "owner" || r === "event_manager";
};

// ---------------------------------------------------------------- guest list enums

const GL_ELIGIBILITY: Record<string, Dto.GuestListDto["eligibility"]> = {
  "complete public profile + profile picture": "complete_public_profile",
  "public profile": "public_profile",
  anyone: "anyone",
};
const GL_CAPTURE: Record<string, Dto.GuestListDto["contactCapture"]> = {
  "email + phone": "email_and_phone",
  "email only": "email_only",
  "phone only": "phone_only",
};
const GL_CONSENT: Record<string, Dto.GuestListDto["marketingConsent"]> = {
  "explicit opt-in required": "explicit_opt_in",
  implied: "implied",
  none: "none",
};
const pickEnum = <T extends string>(map: Record<string, T>, v: string | undefined, fallback: T): T => {
  if (!v) return fallback;
  if ((Object.values(map) as string[]).includes(v)) return v as T;
  return map[v.trim().toLowerCase()] ?? fallback;
};

/** Guest list values in API enum form (older drafts stored the display labels). */
export function normalizeGuestList(g: NonNullable<EventItem["guestList"]>): Dto.GuestListDto {
  return {
    enabled: g.enabled,
    capacity: Math.max(0, Math.round(g.capacity || 0)),
    eligibility: pickEnum(GL_ELIGIBILITY, g.eligibility, "complete_public_profile"),
    contactCapture: pickEnum(GL_CAPTURE, g.contactCapture, "email_and_phone"),
    marketingConsent: pickEnum(GL_CONSENT, g.marketingConsent, "explicit_opt_in"),
  };
}

// ---------------------------------------------------------------- draft ⇄ event

const AREA_LABEL: Record<string, string> = { general: "General", vip: "VIP", backstage: "Backstage", custom: "Custom" };

/** API ticket type → the shape the wizard forms edit (access area label, no stale status fields). */
const ticketForDraft = (t: TicketType): TicketType => ({
  ...t,
  accessArea: t.accessArea ? AREA_LABEL[t.accessArea.toLowerCase()] ?? t.accessArea : undefined,
});

/** Server event → wizard draft (used to edit an event or resume a saved draft). */
export function draftFromEvent(dto: EventDto, invitedGuests?: string[]): DraftEvent {
  const e = eventFromApi(dto);
  const label = dto.category ? taxonomyLabel("event_category", dto.category) : "";
  return {
    ...e,
    category: dto.category ?? "",
    subtitle: label ? `${label} Event` : undefined,
    ticketTypes: e.ticketTypes.map(ticketForDraft),
    guestList: dto.guestList ? normalizeGuestList(dto.guestList) : undefined,
    invitedGuests,
    step: 1,
  };
}

/** Loads GET /events/:id (+ invites) into the wizard draft. */
export async function openEventInWizard(id: string) {
  await loadTaxonomy("event_category");
  const dto = await api.events.get(id);
  let invited: string[] | undefined;
  if (dto.visibility === "invite_only") {
    try {
      const res = await api.events.invites(id, { limit: 100 });
      invited = res.data.filter((i) => i.status !== "revoked").map(inviteKey).filter(Boolean) as string[];
    } catch {
      invited = [];
    }
  }
  useNest.getState().upsertEvents([eventFromApi(dto)]);
  useNest.getState().setDraft(draftFromEvent(dto, invited));
  return dto;
}

const inviteKey = (i: Pick<Dto.InviteDto, "userId" | "email" | "phone">) => i.userId ?? i.email ?? i.phone;

/** An invite entry in the draft: a user id, an email or a phone number. */
export function inviteInput(v: string): { userId?: string; email?: string; phone?: string } {
  if (v.includes("@")) return { email: v };
  if (/^\+?[\d\s()-]{7,}$/.test(v)) return { phone: v.replace(/[\s()-]/g, "") };
  return { userId: v };
}

/** PATCH/POST body for the wizard fields. Door sales and validity are edited on their own screens. */
function eventBody(d: DraftEvent): Dto.EventInput {
  const b = eventToApi(d, (label) => taxonomyKey("event_category", label));
  // never send a free-text label: the API only accepts taxonomy keys (INVALID_CATEGORY)
  b.category = d.category ? taxonomyKey("event_category", d.category) : undefined;
  b.genre = d.genre || undefined;
  b.guestList = d.guestList ? normalizeGuestList(d.guestList) : undefined;
  b.confirmationMessage = d.confirmationMessage ?? "";
  delete b.doorSales;
  if (!d.feePayer) delete b.feePayer;
  return b;
}

// ---------------------------------------------------------------- diff helpers

/** True when any key the draft sets differs from the server value. */
function differs(next: object, cur: object) {
  const c = cur as Record<string, unknown>;
  return Object.entries(next).some(([k, v]) => v !== undefined && JSON.stringify(v) !== JSON.stringify(c[k]));
}

const compact = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export class SyncError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SyncError";
  }
}

let inflight: Promise<EventDto> | null = null;

/**
 * Persist the current wizard draft on the server (create on first save, PATCH + sub-resource diff
 * afterwards). Returns the fresh EventDto. Concurrent calls share one run.
 */
export function saveDraft(): Promise<EventDto> {
  if (!inflight) inflight = runSave().finally(() => (inflight = null));
  return inflight;
}

async function runSave(): Promise<EventDto> {
  const start = useNest.getState().draft;
  if (!start) throw new SyncError("Nothing to save yet.");
  await loadTaxonomy("event_category");
  const d = start;
  if (!d.organizationId) throw new SyncError("Pick the organization that hosts this event.");
  if (!canManageOrg(d.organizationId)) throw new SyncError("Only owners and event managers of this organization can edit its events.");
  if (!d.title?.trim()) throw new SyncError("Add an event name first.");
  if (d.category && !taxonomyKey("event_category", d.category)) throw new SyncError("Pick a category from the list.");

  const ticketed = d.attendance !== "rsvp";
  const tz = d.timezone || undefined;
  const tickets = d.ticketTypes ?? [];
  const body = eventBody(d);

  const ticketMap = new Map<string, string>();
  const ruleMap = new Map<string, string>();
  const groupMap = new Map<string, string>();
  const feeMap = new Map<string, string>();
  const questionMap = new Map<string, string>();
  const tid = (x: string) => ticketMap.get(x) ?? x;

  let id = savedId(d);
  let ev: EventDto;

  try {
    if (!id) {
      ev = await api.events.create({
        ...body,
        organizationId: d.organizationId,
        title: d.title.trim(),
        ticketTypes: ticketed && tickets.length ? tickets.map((t) => ticketTypeToApi(t, tz)) : undefined,
      });
      id = ev.id;
      // initial ticket types come back in the order they were sent
      tickets.forEach((t, i) => {
        const srv = ev.ticketTypes[i]?.name === t.name ? ev.ticketTypes[i] : ev.ticketTypes.find((x) => x.name === t.name);
        if (srv) ticketMap.set(t.id, srv.id);
      });
      remapDraft(start.id, id, ev, { ticketMap });
    } else {
      const server = await api.events.get(id);
      // the attendance model is locked after the first sale; only send it when it changes
      if (body.attendance === server.attendance) delete body.attendance;
      try {
        ev = await api.events.update(id, { ...body, version: d.version ?? server.version });
      } catch (e) {
        if (isApiError(e, "VERSION_CONFLICT")) {
          const fresh = await api.events.get(id);
          useNest.getState().setDraft(draftFromEvent(fresh, d.invitedGuests));
          throw new SyncError("This event was changed somewhere else. We loaded the latest version: check your changes and save again.");
        }
        throw e;
      }
    }
    const eventId = id;

    if (ticketed) {
      // 1. ticket types: add new / update changed (removals wait until rules & groups let go of them)
      const srvTickets = new Map(ev.ticketTypes.map((t) => [t.id, t]));
      for (const t of tickets) {
        if (ticketMap.has(t.id)) continue;
        const input = compact(ticketTypeToApi(t, tz));
        const cur = srvTickets.get(t.id);
        if (cur) {
          const now = ticketTypeToApi(ticketTypeFromApi(cur, tz), tz);
          if (differs(input, { ...now, hidden: cur.hidden, isGuestList: cur.isGuestList })) {
            await api.events.updateTicketType(eventId, t.id, input);
          }
        } else {
          const created = await api.events.addTicketType(eventId, input);
          ticketMap.set(t.id, created.id);
        }
      }
      const keepTickets = new Set(tickets.map((t) => tid(t.id)));

      // 2. ticket rules
      const rules = (d.ticketRules ?? []).filter((r) => keepTickets.has(tid(r.ticketId)) && keepTickets.has(tid(r.dependsOnId)));
      const srvRules = ev.ticketRules ?? (await api.events.ticketRules(eventId));
      for (const r of srvRules) if (!rules.some((x) => x.id === r.id)) await api.events.removeTicketRule(eventId, r.id);
      for (const r of rules) {
        const input = ruleToApi({ ...r, ticketId: tid(r.ticketId), dependsOnId: tid(r.dependsOnId) });
        const cur = srvRules.find((x) => x.id === r.id);
        if (cur) {
          if (differs(input, ruleToApi(ruleFromApi(cur)))) await api.events.updateTicketRule(eventId, r.id, input);
        } else {
          const created = await api.events.addTicketRule(eventId, input);
          ruleMap.set(r.id, created.id);
        }
      }

      // 3. ticket groups: free tickets that move out of a group before adding them elsewhere (TICKET_TYPE_IN_GROUP)
      const groups = (d.ticketGroups ?? []).map((g) => ({ ...g, ticketIds: g.ticketIds.map(tid).filter((x) => keepTickets.has(x)) }));
      const srvGroups = ev.ticketGroups ?? [];
      for (const g of srvGroups) if (!groups.some((x) => x.id === g.id)) await api.events.removeTicketGroup(eventId, g.id);
      for (const g of groups) {
        const cur = srvGroups.find((x) => x.id === g.id);
        if (!cur) continue;
        const kept = cur.ticketTypeIds.filter((x) => g.ticketIds.includes(x));
        if (kept.length !== cur.ticketTypeIds.length) await api.events.updateTicketGroup(eventId, g.id, { ticketTypeIds: kept });
      }
      for (const g of groups) {
        const input = groupToApi(g);
        const cur = srvGroups.find((x) => x.id === g.id);
        if (cur) {
          const now = { name: cur.name, description: cur.description, visibility: cur.visibility, ticketTypeIds: cur.ticketTypeIds };
          if (differs(input, now)) await api.events.updateTicketGroup(eventId, g.id, input);
        } else {
          const created = await api.events.addTicketGroup(eventId, input);
          groupMap.set(g.id, created.id);
        }
      }

      // 4. custom fees (fixed = cents per ticket, percentage = plain percent: see feeToApi)
      const fees = (d.fees ?? []).map((f) => ({ ...f, ticketIds: f.ticketIds?.map(tid).filter((x) => keepTickets.has(x)) }));
      const srvFees = ev.customFees ?? [];
      for (const f of srvFees) if (!fees.some((x) => x.id === f.id)) await api.events.removeCustomFee(eventId, f.id);
      for (const f of fees) {
        const input = feeToApi(f);
        const cur = srvFees.find((x) => x.id === f.id);
        if (cur) {
          if (differs(input, feeToApi(feeFromApi(cur)))) await api.events.updateCustomFee(eventId, f.id, input);
        } else {
          const created = await api.events.addCustomFee(eventId, input);
          feeMap.set(f.id, created.id);
        }
      }

      // 5. ticket types the organizer removed (TICKET_TYPE_IN_USE → disable it instead)
      for (const t of ev.ticketTypes) {
        if (keepTickets.has(t.id) || !t.enabled) continue;
        try {
          await api.events.removeTicketType(eventId, t.id);
        } catch (e) {
          if (isApiError(e, "TICKET_TYPE_IN_USE")) await api.events.updateTicketType(eventId, t.id, { enabled: false });
          else throw e;
        }
      }
    }

    // 6. checkout questions
    const questions = d.questions ?? [];
    const srvQuestions = ev.checkoutQuestions ?? [];
    for (const q of srvQuestions) if (!questions.some((x) => x.id === q.id)) await api.events.removeQuestion(eventId, q.id);
    for (const [i, q] of questions.entries()) {
      const input = questionToApi(q, i);
      const cur = srvQuestions.find((x) => x.id === q.id);
      if (cur) {
        if (differs(input, questionToApi(questionFromApi(cur), cur.sortOrder))) await api.events.updateQuestion(eventId, q.id, input);
      } else {
        const created = await api.events.addQuestion(eventId, input);
        questionMap.set(q.id, created.id);
      }
    }

    // 7. invites (invite-only events)
    if (d.visibility === "invite-only") {
      const existing = (await api.events.invites(eventId, { limit: 100 })).data.filter((i) => i.status !== "revoked");
      const want = d.invitedGuests ?? [];
      const add = want.filter((w) => !existing.some((i) => inviteKey(i) === w));
      if (add.length) await api.events.invite(eventId, add.map(inviteInput));
      for (const i of existing) {
        const k = inviteKey(i);
        if (k && !want.includes(k)) await api.events.revokeInvite(eventId, i.id);
      }
    }
  } finally {
    // keep whatever reached the server, even when a later step failed: the next save resumes from here
    if (id) {
      try {
        const fresh = await api.events.get(id);
        remapDraft(start.id, id, fresh, { ticketMap, ruleMap, groupMap, feeMap, questionMap });
        useNest.getState().upsertEvents([eventFromApi(fresh)]);
        ev = fresh;
      } catch {
        /* the error that got us here is more useful */
      }
    }
  }
  return ev!;
}

/** Swap local ids for server ids in the store draft and take the server version/status. */
function remapDraft(
  localId: string,
  serverId: string,
  ev: EventDto,
  maps: Partial<Record<"ticketMap" | "ruleMap" | "groupMap" | "feeMap" | "questionMap", Map<string, string>>>,
) {
  const st = useNest.getState();
  const d = st.draft;
  if (!d || (d.id !== localId && d.id !== serverId)) return;
  const m = (map: Map<string, string> | undefined, x: string) => map?.get(x) ?? x;
  const t = (x: string) => m(maps.ticketMap, x);
  st.setDraft({
    ...d,
    id: serverId,
    version: ev.version,
    apiStatus: ev.status,
    timezone: ev.timezone,
    slug: ev.slug,
    ticketTypes: d.ticketTypes?.map((x) => ({ ...x, id: t(x.id) })),
    ticketRules: d.ticketRules?.map((r) => ({ ...r, id: m(maps.ruleMap, r.id), ticketId: t(r.ticketId), dependsOnId: t(r.dependsOnId) })),
    ticketGroups: d.ticketGroups?.map((g) => ({ ...g, id: m(maps.groupMap, g.id), ticketIds: g.ticketIds.map(t) })),
    fees: d.fees?.map((f) => ({ ...f, id: m(maps.feeMap, f.id), ticketIds: f.ticketIds?.map(t) })),
    questions: d.questions?.map((q) => ({ ...q, id: m(maps.questionMap, q.id) })),
  });
}

// ---------------------------------------------------------------- publish

/** Save, then POST /events/:id/publish. Result status is `published` or `pending_review`. */
export async function publishDraft(): Promise<EventDto> {
  const saved = await saveDraft();
  if (saved.status === "published" || saved.status === "pending_review") return saved;
  const ev = await api.events.publish(saved.id);
  useNest.getState().upsertEvents([eventFromApi(ev)]);
  return ev;
}

/** Readable list from an error's `details` (EVENT_INCOMPLETE lists the missing fields). */
function detailList(details: unknown): string[] {
  if (!details) return [];
  if (typeof details === "string") return [details];
  if (Array.isArray(details)) return details.flatMap(detailList);
  if (typeof details === "object") {
    const o = details as Record<string, unknown>;
    for (const k of ["missing", "fields", "missingFields", "errors", "issues", "tickets"]) if (o[k]) return detailList(o[k]);
    if (typeof o.message === "string") return [o.message];
    if (typeof o.name === "string" && typeof o.error === "string") return [`${o.name}: ${o.error}`];
  }
  return [];
}

const humanize = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_.]/g, " ").toLowerCase();

/** Message for publish / save failures, with the API codes the wizard knows about spelled out. */
export function wizardErrorMessage(e: unknown): string {
  if (e instanceof SyncError) return e.message;
  if (isApiError(e)) {
    const list = detailList(e.details).map(humanize);
    switch (e.code) {
      case "EVENT_INCOMPLETE":
        return list.length ? `Complete these before publishing: ${list.join(", ")}` : e.message || "Complete the event before publishing";
      case "FEES_EXCEED_PRICE":
        return `Fees would be more than the ticket price${list.length ? ` (${list.join(", ")})` : ""}. Raise the price or let buyers pay the fees.`;
      case "INVALID_CATEGORY":
        return "Pick a category from the list.";
      case "INVALID_TIMEZONE":
        return "The event time zone is not valid. Re-enter the date and time.";
      case "ATTENDANCE_LOCKED":
        return "Ticketed / RSVP can't change after the first sale or RSVP.";
      case "NEED_TWO_TICKET_TYPES":
        return "Create at least two ticket types before grouping them.";
      case "TICKET_TYPE_IN_GROUP":
        return "A ticket type can belong to one group only.";
      case "INVALID_TICKET_RULE":
        return e.message || "One of the ticket rules is not valid.";
      case "USE_TICKET_TYPE_ENDPOINTS":
        return "Ticket types of a published event are edited one by one. Reload the event and try again.";
      case "VALIDATION_ERROR":
        return list.length ? list.join(". ") : e.message;
    }
    return e.message || "Something went wrong";
  }
  return e instanceof Error ? e.message : "Something went wrong";
}

// ---------------------------------------------------------------- media

/**
 * Uploads wizard media to Nest storage (presign → PUT → confirm). `src` is a File, or a local URL
 * from the shared uploader (/uploads/…, blob:, data:) that is fetched and re-uploaded.
 */
export async function uploadEventMedia(
  src: File | { url: string; name?: string; type?: string },
  purpose: "event_cover" | "event_flyer" | "event_gallery",
) {
  if (src instanceof File) return (await uploadFile(src, purpose)).url;
  if (/^https?:\/\//.test(src.url)) return src.url;
  const blob = await (await fetch(src.url)).blob();
  const file = new File([blob], src.name || "upload", { type: src.type || blob.type || "image/jpeg" });
  return (await uploadFile(file, purpose)).url;
}
