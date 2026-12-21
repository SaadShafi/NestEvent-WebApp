import { useNest } from "./store";
import type { EventItem, Organization, TeamMember, User } from "./types";

/**
 * Kept for older imports: the organizer's organization is no longer a fixed demo id.
 * Use `useNest.getState().activeOrgId` / `myOrgs` instead.
 */
export const MY_ORG = "";

export type EventRole = "owner" | TeamMember["role"];

/**
 * What the signed-in user may do on an event: "owner" (Owner of the event's organization),
 * "Event Manager" or "Door Manager" (team member), or null. Roles come from GET /organizations/me.
 */
export function eventRole(
  event: Pick<EventItem, "organizationId">,
  _organizations?: Organization[],
  _user?: Pick<User, "email"> | null,
): EventRole | null {
  void _organizations;
  void _user;
  const role = useNest.getState().myOrgs.find((o) => o.id === event.organizationId)?.role;
  if (role === "owner") return "owner";
  if (role === "event_manager") return "Event Manager";
  if (role === "door_manager") return "Door Manager";
  return null;
}
