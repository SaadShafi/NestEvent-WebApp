/**
 * Nest API HTTP client.
 *
 * - Calls go to the same-origin proxy `/nest-api` (see next.config.ts), which forwards to `<API>/api/v1`.
 * - Sends X-Client-Platform / X-Client-Version / X-Device-Id on every request.
 * - Access token is kept in memory (mirrored to sessionStorage so a reload keeps the session);
 *   the rotating refresh token is kept in localStorage.
 * - On 401 the refresh runs once (single flight) and every waiting call is retried.
 * - Unwraps `{ success, data, pagination }`; failures throw ApiError with the API `code`.
 */

export const API_BASE = "/nest-api";
const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "1.0.0";

const K_REFRESH = "nest.refreshToken";
const K_ACCESS = "nest.accessToken";
const K_DEVICE = "nest.deviceId";

export interface Pagination {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  nextCursor?: string | null;
  unreadCount?: number;
  publishingEnabled?: boolean;
}

export interface Paged<T> {
  data: T[];
  pagination: Pagination;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  requestId?: string;
  /** BUG-10: 400 VALIDATION_ERROR field path → one friendly message, e.g. { "location.city": "City is required" }. */
  fields?: Record<string, string>;
  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string, fields?: Record<string, string>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    this.fields = fields;
  }
}

/** Field errors from an API error (`error.fields`), keyed by field path; {} when there are none. */
export function apiFieldErrors(e: unknown): Record<string, string> {
  return e instanceof ApiError && e.fields && typeof e.fields === "object" ? { ...e.fields } : {};
}

export const isApiError = (e: unknown, code?: string): e is ApiError =>
  e instanceof ApiError && (code === undefined || e.code === code);

/** Message to show the user for any thrown value. VALIDATION_ERROR details are joined. */
export function errorMessage(e: unknown, fallback = "Something went wrong"): string {
  if (e instanceof ApiError) {
    if (e.code === "VALIDATION_ERROR" && Array.isArray(e.details) && e.details.length) {
      return e.details.map(String).join(". ");
    }
    if (e.code === "WEAK_PASSWORD") return e.message || "Password does not meet the requirements";
    return e.message || fallback;
  }
  if (e instanceof Error) return e.message || fallback;
  return fallback;
}

// ---------------------------------------------------------------- tokens

const hasWindow = () => typeof window !== "undefined";

let accessToken: string | null = null;
const listeners = new Set<(signedIn: boolean) => void>();

function safeGet(store: "local" | "session", key: string) {
  if (!hasWindow()) return null;
  try {
    return (store === "local" ? localStorage : sessionStorage).getItem(key);
  } catch {
    return null;
  }
}
function safeSet(store: "local" | "session", key: string, value: string | null) {
  if (!hasWindow()) return;
  try {
    const s = store === "local" ? localStorage : sessionStorage;
    if (value === null) s.removeItem(key);
    else s.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

export const tokens = {
  get access() {
    if (accessToken === null) accessToken = safeGet("session", K_ACCESS);
    return accessToken;
  },
  get refresh() {
    return safeGet("local", K_REFRESH);
  },
  set(t: { accessToken: string; refreshToken?: string }) {
    accessToken = t.accessToken;
    safeSet("session", K_ACCESS, t.accessToken);
    if (t.refreshToken) safeSet("local", K_REFRESH, t.refreshToken);
    listeners.forEach((l) => l(true));
  },
  clear() {
    accessToken = null;
    safeSet("session", K_ACCESS, null);
    safeSet("local", K_REFRESH, null);
    listeners.forEach((l) => l(false));
  },
  /** Called with false when the session ends (refresh failed / revoked). */
  onChange(fn: (signedIn: boolean) => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export function deviceId(): string {
  let id = safeGet("local", K_DEVICE);
  if (!id) {
    id = `web-${hasWindow() && crypto?.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)}`;
    safeSet("local", K_DEVICE, id);
  }
  return id;
}

export const newIdempotencyKey = () =>
  hasWindow() && crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

// ---------------------------------------------------------------- request

type Query = Record<string, string | number | boolean | undefined | null | (string | number)[]>;

export interface RequestOptions {
  query?: Query;
  body?: unknown;
  headers?: Record<string, string | undefined>;
  /** Skip the Authorization header (public auth endpoints). */
  noAuth?: boolean;
  /** Return the whole envelope (data + pagination). */
  raw?: boolean;
  signal?: AbortSignal;
  /** Plain text response (CSV export). */
  text?: boolean;
}

function buildUrl(path: string, query?: Query) {
  const url = `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  if (!query) return url;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) qs.set(k, v.join(","));
    else qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `${url}?${s}` : url;
}

let refreshing: Promise<boolean> | null = null;

/** Rotates the refresh token once for any number of concurrent 401s. */
export function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  const rt = tokens.refresh;
  if (!rt) return Promise.resolve(false);
  refreshing = (async () => {
    try {
      const res = await fetch(buildUrl("/auth/refresh"), {
        method: "POST",
        headers: baseHeaders(),
        body: JSON.stringify({ refreshToken: rt, deviceId: deviceId() }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        tokens.clear();
        return false;
      }
      tokens.set(json.data);
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

function baseHeaders(): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    "X-Client-Platform": "web",
    "X-Client-Version": APP_VERSION,
    "X-Device-Id": deviceId(),
  };
}

const AUTH_DEAD = new Set(["SESSION_REVOKED", "REFRESH_TOKEN_REUSED", "INVALID_REFRESH_TOKEN", "ACCOUNT_DELETED"]);

async function request<T>(method: string, path: string, opts: RequestOptions = {}, retried = false): Promise<T> {
  const headers: Record<string, string> = baseHeaders();
  for (const [k, v] of Object.entries(opts.headers ?? {})) if (v) headers[k] = v;
  const at = opts.noAuth ? null : tokens.access;
  if (at) headers.Authorization = `Bearer ${at}`;
  const hasBody = opts.body !== undefined && method !== "GET";
  if (!hasBody) delete headers["Content-Type"];

  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      body: hasBody ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    throw new ApiError(0, "NETWORK_ERROR", "Can't reach Nest right now. Check your connection and try again.");
  }

  if (opts.text && res.ok) return (await res.text()) as unknown as T;

  const json = await res.json().catch(() => null);

  if (res.status === 401 && !opts.noAuth && !retried && tokens.refresh) {
    const code = json?.error?.code;
    if (!AUTH_DEAD.has(code)) {
      const ok = await refreshSession();
      if (ok) return request<T>(method, path, opts, true);
    } else tokens.clear();
  }

  if (!res.ok || !json || json.success === false) {
    const err = json?.error ?? {};
    if (res.status === 401 && AUTH_DEAD.has(err.code)) tokens.clear();
    throw new ApiError(
      res.status,
      err.code ?? (res.status === 404 ? "NOT_FOUND" : "INTERNAL_ERROR"),
      err.message ?? `Request failed (${res.status})`,
      err.details,
      err.requestId,
      err.fields,
    );
  }
  return (opts.raw ? { data: json.data, pagination: json.pagination ?? {} } : json.data) as T;
}

export const http = {
  get: <T>(path: string, opts?: RequestOptions) => request<T>("GET", path, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("POST", path, { ...opts, body: body ?? {} }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("PUT", path, { ...opts, body: body ?? {} }),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>("PATCH", path, { ...opts, body: body ?? {} }),
  del: <T>(path: string, body?: unknown, opts?: RequestOptions) =>
    request<T>("DELETE", path, { ...opts, body }),
  /** GET a list with its pagination envelope. */
  list: <T>(path: string, query?: Query, opts?: RequestOptions) =>
    request<Paged<T>>("GET", path, { ...opts, query, raw: true }),
};

/** Money: API sends integer cents. */
export const fromCents = (c: number | null | undefined) => (c ?? 0) / 100;
export const toCents = (d: number) => Math.round(d * 100);
