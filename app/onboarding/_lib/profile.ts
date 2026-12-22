"use client";

/** Profile API glue shared by Onboarding → Profile Setup and Account → Edit Profile. */
import { api, isApiError, uploadFile, type Dto } from "@/lib/api";
import { setMe } from "@/lib/api/session";
import { useNest } from "@/lib/store";
import { buildSocialsPayload, type FormSocialKey } from "@/lib/socials";
import type { LocationValue } from "@/lib/types";

/** Fresh /users/me (also refreshes the store user). */
export async function loadMe() {
  const me = await api.users.me();
  setMe(me);
  return me;
}

const norm = (s?: string) => (s ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** Error text for a display name (length / taken + suggestions), or undefined when it can be used. */
export async function displayNameError(name: string, current?: string): Promise<string | undefined> {
  const v = name.trim();
  if (v.length < 3 || v.length > 30) return "Display name must be 3–30 characters";
  if (norm(v) === norm(current)) return undefined;
  try {
    const r = await api.users.checkDisplayName(v);
    if (r.available) return undefined;
    return r.suggestions?.length ? `That name is taken. Try ${r.suggestions.join(", ")}` : "That display name is taken";
  } catch {
    return undefined; // the save call validates again
  }
}

/** 409 DISPLAY_NAME_TAKEN / 422 DISPLAY_NAME_INVALID → field error. */
export function displayNameSaveError(e: unknown): string | undefined {
  if (isApiError(e, "DISPLAY_NAME_TAKEN")) {
    const s = (e.details as { suggestions?: string[] } | undefined)?.suggestions;
    return s?.length ? `That name is taken. Try ${s.join(", ")}` : "That display name is taken";
  }
  if (isApiError(e, "DISPLAY_NAME_INVALID")) return "Display name must be 3–30 characters";
  return undefined;
}

/** Uploads a new avatar (POST /media/avatar/confirm sets it on the account right away). */
export async function uploadAvatar(file: File) {
  const r = await uploadFile(file, "avatar");
  useNest.getState().updateUser({ avatar: r.url });
  return r;
}

export interface ProfileFields {
  displayName: string;
  bio: string;
  /** "" removes the current avatar; undefined leaves it alone. */
  avatar?: string;
  /** The rows the form shows; an off or blank row removes that link. */
  socials: Record<FormSocialKey, { url: string; on: boolean }>;
  location: LocationValue | null;
  city: string;
  country: string;
  zipcode: string;
}

/** PATCH /users/me with the form values; returns the updated profile (already in the store). */
export async function saveProfile(me: Dto.MeDto | null, f: ProfileFields) {
  const loc: Dto.LocationDto = {
    address: f.location?.address || [f.city, f.country].filter(Boolean).join(", ") || undefined,
    city: f.city.trim() || f.location?.city || undefined,
    country: f.country.trim() || f.location?.country || undefined,
    zipcode: f.zipcode.trim() || f.location?.zipcode || undefined,
    lat: f.location?.lat,
    lng: f.location?.lng,
  };
  const hasLoc = Object.values(loc).some((v) => v !== undefined && v !== "");
  const body: Parameters<typeof api.users.updateMe>[0] = {
    bio: f.bio.trim(),
    // BUG-01: URL sets, null removes; links the form doesn't show (tiktok / website) are kept
    socials: buildSocialsPayload(f.socials, me?.socials),
    ...(hasLoc ? { location: loc } : {}),
  };
  if (f.displayName.trim() !== (me?.displayName ?? "")) body.displayName = f.displayName.trim();
  if (f.avatar === "" && (me?.avatar || useNest.getState().user?.avatar)) body.avatar = "";
  const updated = await api.users.updateMe(body);
  setMe(updated);
  return updated;
}
