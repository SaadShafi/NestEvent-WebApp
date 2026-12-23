/**
 * BUG-07: Create / Edit Organization rules, checked in one pass on the client (same rules as POST /organizations).
 * Mandatory: cover, profile picture, name (2–60), type, bio (max 200), at least one category,
 * country, city, location and zipcode. Email and phone stay optional (pending product decision).
 */
import { isEmail } from "@/lib/utils";
import { placeErrors, type Country } from "@/lib/place";

export const ORG_NAME_MIN = 2;
export const ORG_NAME_MAX = 60;
export const ORG_BIO_MAX = 200;
export const ORG_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const ORG_IMAGE_ACCEPT = "image/jpeg,image/png";

/** Order of fields on the form; the first one with an error gets focus. */
export const ORG_FIELDS = ["cover", "logo", "name", "type", "description", "categories", "email", "phone", "country", "city", "location", "zipcode"] as const;
export type OrgField = (typeof ORG_FIELDS)[number];
export type OrgErrors = Partial<Record<OrgField | `socials.${string}`, string>>;

export interface OrgFormValues {
  cover?: string;
  logo?: string;
  name: string;
  type: string;
  description: string;
  categories: string[];
  email: string;
  /** Digits typed in the phone field (without the dial code). */
  phone: string;
  country: string;
  city: string;
  zipcode: string;
  location: { address?: string } | null;
}

/** JPG or PNG, at most 10 MB. */
export function imageFileError(file: { type: string; size: number; name?: string }): string | undefined {
  const type = file.type.toLowerCase();
  const byExt = /\.(jpe?g|png)$/i.test(file.name ?? "");
  if (!(type === "image/jpeg" || type === "image/png" || (!type && byExt))) return "Use a JPG or PNG image";
  if (file.size > ORG_IMAGE_MAX_BYTES) return "Images can be at most 10 MB";
  return undefined;
}

export function orgFormErrors(v: OrgFormValues, countries: readonly Country[]): OrgErrors {
  const e: OrgErrors = {};
  if (!v.cover) e.cover = "Add a cover image";
  if (!v.logo) e.logo = "Add a profile picture";
  const name = v.name.trim();
  if (!name) e.name = "Organization name is required";
  else if (name.length < ORG_NAME_MIN || name.length > ORG_NAME_MAX) e.name = `Organization name must be ${ORG_NAME_MIN}–${ORG_NAME_MAX} characters`;
  if (!v.type) e.type = "Choose an organization type";
  const bio = v.description.trim();
  if (!bio) e.description = "Add a short bio";
  else if (bio.length > ORG_BIO_MAX) e.description = `Bio can be at most ${ORG_BIO_MAX} characters`;
  if (!v.categories.length) e.categories = "Choose at least one category";
  if (v.email.trim() && !isEmail(v.email.trim())) e.email = "Enter a valid email";
  const digits = v.phone.replace(/\D/g, "");
  if (digits && (digits.length < 6 || digits.length > 14)) e.phone = "Enter a valid phone number";
  Object.assign(e, placeErrors(countries, v, true));
  if (!v.location?.address?.trim()) e.location = "Pick a location from the suggestions";
  return e;
}

/** API `error.fields` (POST/PATCH /organizations) → form fields. */
export function orgApiErrors(fields: Record<string, string>): OrgErrors {
  const out: OrgErrors = {};
  for (const [path, raw] of Object.entries(fields)) {
    const msg = /GET \//.test(raw) ? "Choose a value from the list" : raw;
    const k =
      path === "location" || path === "location.address" || path === "location.lat" || path === "location.lng"
        ? "location"
        : path.startsWith("location.")
          ? path.slice("location.".length)
          : path.startsWith("categories")
            ? "categories"
            : path;
    if ((ORG_FIELDS as readonly string[]).includes(k) || k.startsWith("socials.")) out[k as OrgField] ??= msg;
  }
  return out;
}

export const firstError = (e: OrgErrors) => ORG_FIELDS.find((f) => e[f]) ?? (Object.keys(e)[0] as OrgField | undefined);

// ---------------------------------------------------------------- Skip → local draft

const DRAFT_KEY = "nest.orgDraft";

export type OrgDraft = Partial<OrgFormValues> & { socials?: Record<string, { url: string; on: boolean }>; dial?: string; savedAt?: string };

/** Saves the form so "Skip" never loses work. Returns false when the browser refuses (e.g. storage full). */
export function saveOrgDraft(d: OrgDraft): boolean {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, savedAt: new Date().toISOString() }));
    return true;
  } catch {
    try {
      // large local images can overflow storage: keep everything else
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, cover: undefined, logo: undefined, savedAt: new Date().toISOString() }));
      return true;
    } catch {
      return false;
    }
  }
}

export function loadOrgDraft(): OrgDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as OrgDraft) : null;
  } catch {
    return null;
  }
}

export function clearOrgDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage unavailable */
  }
}
