/** BUG-03: rules for "Create verified event post". */
import type { Dto } from "@/lib/api";

/** Why the option is disabled, or undefined when it can be used. `eligible` is the GET /posts/verified-events count (null = loading). */
export function verifiedPostTip(eligible: number | null, signedIn: boolean): string | undefined {
  if (!signedIn) return "Sign in to create a verified event post";
  if (eligible === null) return "Checking your tickets…";
  if (eligible === 0) return "Get a ticket or RSVP to an event to post about it";
  return undefined;
}

/** The picked event only counts when it is in the eligible list (guards a stale or hand-made URL / state). */
export function eligibleEventId(eligible: Dto.VerifiedPostEventDto[] | null, picked: string): string {
  return eligible?.some((e) => e.eventId === picked) ? picked : "";
}

/** POST /posts fields for the post type: a verified post always sends verified: true with its event. */
export function verifiedPostFields(verified: boolean, eventId: string): { verified?: true; eventId?: string } | null {
  if (!verified) return {};
  return eventId ? { verified: true, eventId } : null;
}
