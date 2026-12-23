"use client";

/**
 * Session glue between the Nest API and the zustand store: applies auth results, restores the
 * session on load, keeps the user's organizations/roles and the CMS taxonomies in the store.
 */
import { useNest } from "../store";
import type { Role, User } from "../types";
import { api, deviceId, isApiError, tokens } from "./index";
import type { TaxonomyKind } from "./endpoints";
import { orgFromApi, userFromApi } from "./mappers";
import { disconnectSocket } from "./realtime";
import type { AuthResultDto, MeDto, PhoneOtpResultDto } from "./types";

const roleOf = (me: MeDto): Role => (me.preferredMode === "host" ? "organizer" : "guest");

/** Store the user from a MeDto, keeping the role the UI is currently in unless told otherwise. */
export function setMe(me: MeDto, role?: Role): User {
  const st = useNest.getState();
  const user = userFromApi(me, role ?? (st.user ? st.role : roleOf(me)));
  useNest.setState({
    user,
    role: user.role,
    interests: me.interests ?? st.interests,
    // users who already chose interests skip onboarding
    onboarded: st.onboarded || !!me.interests?.length,
  });
  return user;
}

/** What the auth screen should do next after a login / register / social / OTP result. */
export type NextStep = "verify-email" | "verify-phone" | "terms" | "onboarding" | "done";

export function applyAuthResult(res: AuthResultDto | PhoneOtpResultDto, role?: Role): NextStep {
  if (res.tokens) tokens.set(res.tokens);
  if (res.user) setMe(res.user, role);
  void loadMyOrganizations();
  const r = res as Partial<AuthResultDto>;
  if (r.emailVerificationRequired) return "verify-email";
  if (r.termsAcceptanceRequired) return "terms";
  if (r.phoneVerificationRequired) return "verify-phone";
  return useNest.getState().onboarded ? "done" : "onboarding";
}

export const login = async (email: string, password: string, role?: Role) =>
  applyAuthResult(await api.auth.login({ email, password, deviceId: deviceId() }), role);

/** Ends the session on the server and locally. */
export async function logout() {
  const rt = tokens.refresh;
  try {
    if (tokens.access) await api.auth.logout(rt ?? undefined);
  } catch {
    /* already signed out on the server */
  }
  tokens.clear();
  disconnectSocket();
  useNest.getState().signOut();
}

/** GET /organizations/me → myOrgs (+ organizations cache). Picks an active org if none. */
export async function loadMyOrganizations(opts: { strict?: boolean } = {}) {
  if (!tokens.access && !tokens.refresh) return [];
  try {
    const orgs = await api.organizations.mine();
    const st = useNest.getState();
    st.upsertOrganizations(orgs.map((o) => orgFromApi(o)));
    const myOrgs = orgs.map((o) => ({ id: o.id, role: o.myRole ?? "owner" }));
    const activeOrgId = st.activeOrgId && myOrgs.some((o) => o.id === st.activeOrgId) ? st.activeOrgId : (myOrgs[0]?.id ?? null);
    useNest.setState({ myOrgs, activeOrgId });
    return orgs;
  } catch (e) {
    if (opts.strict) throw e;
    return [];
  }
}

/** BUG-04: an organizer with no organization starts at Create Organization; otherwise the dashboard. */
export const organizerHomePath = (orgCount: number) => (orgCount > 0 ? "/dashboard" : "/organizer/organization/new");

/**
 * Where "Become Organizer", Switch Role and sign-in send an organizer (GET /organizations/me).
 * If the list can't be loaded, the dashboard is the safe choice (it never hides an existing organization).
 */
export async function organizerHome(): Promise<string> {
  try {
    return organizerHomePath((await loadMyOrganizations({ strict: true })).length);
  } catch {
    return "/dashboard";
  }
}

const taxonomyLoads = new Map<TaxonomyKind, Promise<unknown>>();
/** Loads a CMS list once per session into store.taxonomy[kind]. */
export function loadTaxonomy(kind: TaxonomyKind) {
  if (!taxonomyLoads.has(kind)) {
    taxonomyLoads.set(
      kind,
      api.taxonomy
        .list(kind)
        .then((items) => useNest.setState((s) => ({ taxonomy: { ...s.taxonomy, [kind]: items } })))
        .catch(() => taxonomyLoads.delete(kind)),
    );
  }
  return taxonomyLoads.get(kind)!;
}

/** Label for a taxonomy key ("food_and_drink" → "Food & Drink"); falls back to a humanised key. */
export function taxonomyLabel(kind: TaxonomyKind, key?: string) {
  if (!key) return "";
  const hit = useNest.getState().taxonomy[kind]?.find((t) => t.key === key);
  return hit?.label ?? key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Key for a label or key typed in the UI; undefined when the list doesn't know it. */
export function taxonomyKey(kind: TaxonomyKind, labelOrKey?: string) {
  if (!labelOrKey) return undefined;
  const v = labelOrKey.trim().toLowerCase();
  const list = useNest.getState().taxonomy[kind] ?? [];
  return list.find((t) => t.key === v || t.label.toLowerCase() === v)?.key;
}

let booted: Promise<void> | null = null;

/** Restore the session on app start: rotate tokens if needed, load /auth/me, orgs and taxonomies. */
export function bootstrapSession() {
  if (booted) return booted;
  booted = (async () => {
    void loadTaxonomy("event_category");
    void loadTaxonomy("interest");
    if (!tokens.access && !tokens.refresh) {
      // a user left over from the demo store without API tokens is not signed in
      if (useNest.getState().user) useNest.getState().signOut();
      return;
    }
    try {
      const me = await api.auth.me();
      setMe(me);
      await loadMyOrganizations();
    } catch (e) {
      if (isApiError(e) && (e.status === 401 || e.status === 403)) {
        if (e.code !== "TERMS_ACCEPTANCE_REQUIRED") {
          tokens.clear();
          useNest.getState().signOut();
        }
      }
    }
  })();
  return booted;
}

// a refresh that fails (revoked / reused token) signs the UI out as well
if (typeof window !== "undefined") {
  tokens.onChange((signedIn) => {
    if (!signedIn && useNest.getState().user) useNest.getState().signOut();
  });
}

/** Role of the signed-in user in an organization (null when not a member). */
export function orgRole(orgId: string | undefined) {
  if (!orgId) return null;
  return useNest.getState().myOrgs.find((o) => o.id === orgId)?.role ?? null;
}
