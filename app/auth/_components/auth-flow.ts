"use client";

/** Shared helpers for the auth screens (verify / reset / terms / role). */
import { takeNext } from "@/lib/auth-next";
import { api, isApiError, type ApiError } from "@/lib/api";
import { organizerHome, setMe } from "@/lib/api/session";
import { useNest } from "@/lib/store";

const PENDING_PHONE = "nest.pendingPhone";
const RESET_TOKEN = "nest.resetToken";

function read(key: string) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string | null) {
  try {
    if (v === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, v);
  } catch {
    /* storage unavailable */
  }
}

/** E.164 phone typed at sign-up, verified right after the email. */
export const pendingPhone = {
  get: () => read(PENDING_PHONE),
  clear: () => write(PENDING_PHONE, null),
};

/** Single-use reset token from POST /auth/password-reset/verify (valid 10 minutes). */
export const resetToken = {
  get: () => read(RESET_TOKEN),
  set: (t: string) => write(RESET_TOKEN, t),
  clear: () => write(RESET_TOKEN, null),
};

/** `+1` + `(415) 555-2671` → `+14155552671`. */
export const toE164 = (dial: string, phone: string) => `${dial}${phone.replace(/\D/g, "")}`;

/** Outside production the API returns `devCode` when SMS/email isn't configured. */
export function devCodeOf(res: unknown): string | undefined {
  const c = (res as { devCode?: unknown } | null | undefined)?.devCode;
  return typeof c === "string" || typeof c === "number" ? String(c) : undefined;
}

/** Seconds to wait from a 429 (OTP_COOLDOWN / RATE_LIMITED) error, if the API said so. */
export function retryAfter(e: unknown): number | undefined {
  if (!isApiError(e) || e.status !== 429) return undefined;
  const s = (e.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds;
  return typeof s === "number" && s > 0 ? Math.ceil(s) : undefined;
}

const RULES: Record<string, string> = {
  min_length: "at least 12 characters",
  max_length: "at most 128 characters",
  uppercase: "an uppercase letter",
  lowercase: "a lowercase letter",
  digit: "a number",
  symbol: "a symbol",
};

/** 400 WEAK_PASSWORD → "Password needs: a symbol, a number" (every failed rule at once). */
export function weakPasswordMessage(e: unknown): string | undefined {
  if (!isApiError(e, "WEAK_PASSWORD")) return undefined;
  const f = ((e as ApiError).details as { failures?: string[] } | undefined)?.failures;
  return f?.length ? `Password needs: ${f.map((x) => RULES[x] ?? x.replace(/_/g, " ")).join(", ")}` : (e as ApiError).message;
}

/**
 * Where a signed-in user goes after a verification / terms step:
 * email code → Terms → phone code → onboarding → dashboard (or the page they came from).
 */
export async function nextAuthStep(): Promise<string> {
  try {
    const me = await api.auth.me();
    setMe(me);
    if (!me.emailVerified && me.email) return `/auth/verify?flow=signup&email=${encodeURIComponent(me.email)}`;
    if (me.termsAcceptanceRequired) return "/auth/terms";
    if (!me.phoneVerified && (pendingPhone.get() || me.phone)) return "/auth/verify?flow=phone";
  } catch (e) {
    if (isApiError(e, "TERMS_ACCEPTANCE_REQUIRED")) return "/auth/terms";
    if (isApiError(e) && e.status === 401) return "/auth/sign-in";
  }
  if (!useNest.getState().onboarded) return "/onboarding/interests";
  return takeNext() ?? (useNest.getState().role === "organizer" ? organizerHome() : "/dashboard");
}
