import type { EventItem, Organization, TeamMember, User } from "./types";

/** The signed-in organizer's own organization in the demo data. */
export const MY_ORG = "org-nightbloom";

export type EventRole = "owner" | TeamMember["role"];

/**
 * What the signed-in user may do on an event: "owner" (their own event / organization),
 * "Event Manager" or "Door Manager" (a team member of the event's organization), or null.
 */
export function eventRole(
  event: Pick<EventItem, "ownerId" | "organizationId">,
  organizations: Organization[],
  user: Pick<User, "email"> | null,
): EventRole | null {
  const org = organizations.find((o) => o.id === event.organizationId);
  if (event.ownerId === "me" || event.organizationId === MY_ORG || org?.ownerId === "me") return "owner";
  const email = user?.email.trim().toLowerCase();
  const member = email ? org?.team?.find((m) => m.email.trim().toLowerCase() === email) : undefined;
  return member?.role ?? null;
}
