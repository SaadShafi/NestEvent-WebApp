/**
 * Per-event state kept for the browser tab (sessionStorage):
 * - the unlock token of a password-protected event (POST /events/:id/unlock → X-Event-Access), and
 * - the promoter tracking `ref` the guest arrived with (/e/:slug?ref= or /events/:id?ref=), sent as
 *   `ref` on the page view and as `trackingRef` on the RSVP / order.
 */
import type { EventAccess } from "@/lib/api";

const K_ACCESS = (id: string) => `nest.eventAccess.${id}`;
const K_REF = (id: string) => `nest.trackingRef.${id}`;

function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Access headers for a password-protected event the guest unlocked in this tab (undefined when none / expired). */
export function getEventAccess(eventId: string): EventAccess | undefined {
  const s = store();
  const raw = s?.getItem(K_ACCESS(eventId));
  if (!raw) return undefined;
  try {
    const { token, expiresAt } = JSON.parse(raw) as { token?: string; expiresAt?: string };
    if (!token || (expiresAt && new Date(expiresAt).getTime() <= Date.now())) {
      s?.removeItem(K_ACCESS(eventId));
      return undefined;
    }
    return { access: token };
  } catch {
    s?.removeItem(K_ACCESS(eventId));
    return undefined;
  }
}

export function setEventAccess(eventId: string, token: string, expiresAt?: string) {
  store()?.setItem(K_ACCESS(eventId), JSON.stringify({ token, expiresAt }));
}

export function clearEventAccess(eventId: string) {
  store()?.removeItem(K_ACCESS(eventId));
}

/** Tracking link ref to attribute this guest's view / RSVP / order to (undefined when none). */
export function getTrackingRef(eventId: string): string | undefined {
  return store()?.getItem(K_REF(eventId)) || undefined;
}

export function setTrackingRef(eventId: string, ref: string | null | undefined) {
  if (ref) store()?.setItem(K_REF(eventId), ref);
}

const K_RSVP = (id: string) => `nest.rsvpConfirmation.${id}`;

/** The organizer's confirmation message returned by POST /orders/rsvp, shown on RSVP Confirmed. */
export function setRsvpConfirmation(eventId: string, message: string | undefined) {
  if (message) store()?.setItem(K_RSVP(eventId), message);
  else store()?.removeItem(K_RSVP(eventId));
}

export function getRsvpConfirmation(eventId: string): string | undefined {
  return store()?.getItem(K_RSVP(eventId)) || undefined;
}
