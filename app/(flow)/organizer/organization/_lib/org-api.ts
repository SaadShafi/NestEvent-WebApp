"use client";

import { uploadFile } from "@/lib/api";
import type { MediaPurpose, OrgRole } from "@/lib/api/types";
import type { TeamMember } from "@/lib/types";

/**
 * The shared UploadZone stores picks on the local upload route (or as data: URLs). The API needs the
 * file in its own storage: re-read the local file and send it through presign → PUT → confirm.
 * URLs already served by the API's storage are returned unchanged.
 */
export async function toApiMedia(url: string | undefined, purpose: MediaPurpose, name = "image") {
  if (!url) return undefined;
  const local = url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("/");
  if (!local) return url;
  const blob = await (await fetch(url)).blob();
  const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
  const file = new File([blob], `${name}.${ext}`, { type: blob.type || "image/jpeg" });
  return (await uploadFile(file, purpose)).url;
}

export const ROLE_TO_API: Record<TeamMember["role"], Exclude<OrgRole, "owner">> = {
  "Event Manager": "event_manager",
  "Door Manager": "door_manager",
};

export const roleLabel = (r: OrgRole) => (r === "door_manager" ? "Door Manager" : r === "owner" ? "Owner" : "Event Manager");

const DIALS = ["+971", "+92", "+91", "+61", "+49", "+44", "+33", "+1"];

/** "+14155552671" → { dial: "+1", number: "4155552671" } (for the PhoneInput). */
export function splitPhone(phone?: string) {
  const p = (phone ?? "").replace(/[^\d+]/g, "");
  const dial = DIALS.find((d) => p.startsWith(d));
  return dial ? { dial, number: p.slice(dial.length) } : { dial: "+1", number: p.replace(/^\+/, "") };
}

/** E.164 from the PhoneInput parts ("+1", "415 555 2671" → "+14155552671"). */
export const e164 = (dial: string, number: string) => {
  const digits = number.replace(/\D/g, "");
  return digits ? `${dial}${digits}` : undefined;
};
