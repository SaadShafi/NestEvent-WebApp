/**
 * Social links shared by Profile Setup, Edit Profile and Create/Edit Organization (BUG-01).
 *
 * API contract for `socials` on POST/PATCH bodies, per link:
 * a URL sets it, `null` removes it, a missing key leaves it unchanged.
 * Never send "" — older API builds reject it with "must be a URL address".
 */

export const SOCIAL_KEYS = ["instagram", "x", "youtube", "snapchat", "tiktok", "website"] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];
/** Links the web forms show; the rest (tiktok, website) are kept as they are. */
export const FORM_SOCIAL_KEYS = ["instagram", "x", "youtube", "snapchat"] as const;
export type FormSocialKey = (typeof FORM_SOCIAL_KEYS)[number];

export type SocialsPayload = Partial<Record<SocialKey, string | null>>;
export type SocialErrors = Partial<Record<SocialKey, string>>;

export const SOCIAL_LINK_MAX = 500;
export const INVALID_LINK = "Enter a valid link, such as https://example.com/yourname";

const isKey = (k: string): k is SocialKey => (SOCIAL_KEYS as readonly string[]).includes(k);

/** Error text for one link, or undefined when it is blank or a valid http(s) URL. */
export function socialLinkError(value: string | null | undefined): string | undefined {
  const v = (value ?? "").trim();
  if (!v) return undefined;
  if (v.length > SOCIAL_LINK_MAX) return `Links can be at most ${SOCIAL_LINK_MAX} characters`;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return INVALID_LINK;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return INVALID_LINK;
  // a real host: "localhost" or a dotted name with a 2+ letter TLD, no spaces
  const host = url.hostname;
  if (!(host === "localhost" || /^[^\s.]+(\.[^\s.]+)*\.[a-z]{2,}$/i.test(host))) return INVALID_LINK;
  return undefined;
}

/** Inline errors for every shown link (only `on` links are checked; blank ones are fine). */
export function socialErrors(links: Partial<Record<SocialKey, { url: string; on: boolean }>>): SocialErrors {
  const out: SocialErrors = {};
  for (const [k, row] of Object.entries(links)) {
    if (!isKey(k) || !row?.on) continue;
    const err = socialLinkError(row.url);
    if (err) out[k] = err;
  }
  return out;
}

/**
 * Request body for the links the form shows: a trimmed URL when the row is on and filled, otherwise `null` (remove).
 * Links the form doesn't show are copied from `current` so they survive on API builds that replace the whole object.
 */
export function buildSocialsPayload(
  shown: Partial<Record<SocialKey, { url: string; on: boolean }>>,
  current?: Partial<Record<SocialKey, string | null>> | null,
): SocialsPayload {
  const out: SocialsPayload = {};
  for (const k of SOCIAL_KEYS) {
    const row = shown[k];
    if (row) {
      const v = row.url.trim();
      out[k] = row.on && v ? v : null;
    } else {
      const v = current?.[k]?.trim();
      if (v) out[k] = v;
    }
  }
  return out;
}

/** For a new record: only links that are on and filled; undefined when there are none. */
export function socialsForCreate(shown: Partial<Record<SocialKey, { url: string; on: boolean }>>): SocialsPayload | undefined {
  const out: SocialsPayload = {};
  for (const k of SOCIAL_KEYS) {
    const row = shown[k];
    const v = row?.url.trim();
    if (row?.on && v) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** API → form: drops empty / null links. */
export function socialsFromApi(s: Partial<Record<SocialKey, string | null>> | null | undefined) {
  if (!s) return undefined;
  const out: Partial<Record<SocialKey, string>> = {};
  for (const k of SOCIAL_KEYS) {
    const v = s[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim();
  }
  return out;
}

/**
 * Maps a 400 VALIDATION_ERROR on `socials.*` to friendly per-link messages.
 * `details` is class-validator output, e.g. ["socials.x must be a URL address"].
 */
export function socialFieldErrors(err: unknown): SocialErrors {
  const out: SocialErrors = {};
  const e = err as { code?: string; details?: unknown; fields?: Record<string, string> } | null;
  if (!e || e.code !== "VALIDATION_ERROR") return out;
  // BUG-10: newer API builds send one friendly message per field path
  if (e.fields && typeof e.fields === "object") {
    for (const [path, msg] of Object.entries(e.fields)) {
      const m = /^socials\.([a-z]+)$/i.exec(path);
      if (m && isKey(m[1])) out[m[1]] = msg;
    }
    if (Object.keys(out).length) return out;
  }
  if (!Array.isArray(e.details)) return out;
  for (const d of e.details) {
    const text = typeof d === "string" ? d : typeof d === "object" && d ? String((d as { path?: string; message?: string }).path ?? (d as { message?: string }).message ?? "") : "";
    const m = /(?:^|\s)socials\.([a-z]+)/i.exec(text);
    if (m && isKey(m[1])) out[m[1]] = /longer|shorter|at most/i.test(text) ? `Links can be at most ${SOCIAL_LINK_MAX} characters` : INVALID_LINK;
  }
  return out;
}
