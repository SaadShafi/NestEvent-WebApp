"use client";

/**
 * EVT-09 offline door scanning in the browser.
 *
 * 1. POST /events/:id/scan/devices registers this browser (stable deviceId in localStorage) and returns a
 *    base64 deviceKey once; it is kept in localStorage for this event.
 * 2. GET /events/:id/scan/roster (X-Device-Id) returns the roster encrypted with AES-256-GCM, key =
 *    HKDF-SHA256(ikm = deviceKey bytes, salt = utf8(eventId), info = utf8("nest-roster-v1"), 32 bytes).
 *    The encrypted copy is stored; it is decrypted in memory with WebCrypto.
 * 3. Scans are checked against the roster in the backend's order: signature (NEST2|ticketId|eventId|code|sig,
 *    sig = base64url(HMAC-SHA256(qr.key, "ticketId|eventId|code"))[0..22]) → ticket by sha256(code) → revoked →
 *    refunded → refund pending → checked in (or admitted earlier on this device) → validFrom / validUntil.
 * 4. Admissions are queued (scanId UUID, monotonic sequence) and uploaded with POST /events/:id/scan/sync.
 *    The server decides: the first valid scan wins, later ones come back as conflicts.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import type { EncryptedRosterDto, OfflineRosterDto, OfflineScanInput, OfflineSyncResultDto } from "@/lib/api/types";

type RosterTicket = OfflineRosterDto["tickets"][number];

/* ---------- storage ---------- */

const DEVICE_ID_KEY = "nest:door-device-id";
const regKey = (eventId: string) => `nest:door-device:${eventId}`;
const rosterKey = (eventId: string) => `nest:door-roster:${eventId}`;
const queueKey = (eventId: string) => `nest:door-queue:${eventId}`;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Stable id of this browser as a door device (8-100 chars: letters, digits, - _). */
export function deviceId(): string {
  let id = "";
  try {
    id = localStorage.getItem(DEVICE_ID_KEY) ?? "";
  } catch {
    /* storage unavailable */
  }
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(id)) {
    id = `web-${crypto.randomUUID()}`;
    try {
      localStorage.setItem(DEVICE_ID_KEY, id);
    } catch {
      /* storage unavailable: a new id per session */
    }
  }
  return id;
}

export interface DeviceRegistration {
  deviceId: string;
  deviceKey: string;
  authorizedUntil: string;
  name?: string;
  salt: string;
  info: string;
}

export interface QueuedScan extends OfflineScanInput {
  ticketId: string;
  holderName?: string;
  ticketTypeName?: string;
}

export interface QueueState {
  sequence: number;
  scans: QueuedScan[];
  lastSyncAt?: string;
  /** results of the last sync that were not accepted (shown until the next sync) */
  rejected: OfflineSyncResultDto["results"];
  accepted: number;
}

const EMPTY_QUEUE: QueueState = { sequence: 0, scans: [], rejected: [], accepted: 0 };

export const readQueue = (eventId: string): QueueState => ({ ...EMPTY_QUEUE, ...(read<QueueState>(queueKey(eventId)) ?? {}) });

/* ---------- crypto ---------- */

const utf8 = (s: string) => new TextEncoder().encode(s);

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const norm = b64.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(norm + "===".slice((norm.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64Url(bytes: ArrayBuffer) {
  let bin = "";
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Hex(s: string) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", utf8(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** True when WebCrypto is available (secure context: https or localhost). */
export const cryptoReady = () => typeof window !== "undefined" && !!window.crypto?.subtle && window.isSecureContext;

/** AES-256-GCM, key = HKDF-SHA256(deviceKey, salt = eventId, info = "nest-roster-v1"). */
export async function decryptRoster(enc: EncryptedRosterDto, deviceKeyB64: string): Promise<OfflineRosterDto> {
  if (enc.alg !== "A256GCM" || enc.kdf !== "HKDF-SHA256") throw new Error(`Unsupported roster encryption (${enc.alg} / ${enc.kdf})`);
  const ikm = await crypto.subtle.importKey("raw", b64ToBytes(deviceKeyB64), "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: utf8(enc.salt), info: utf8(enc.info) },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  // WebCrypto wants ciphertext || tag
  const ct = b64ToBytes(enc.ciphertext);
  const tag = b64ToBytes(enc.tag);
  const data = new Uint8Array(ct.length + tag.length);
  data.set(ct);
  data.set(tag, ct.length);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(enc.iv), tagLength: 128 }, key, data);
  return JSON.parse(new TextDecoder().decode(plain)) as OfflineRosterDto;
}

/* ---------- offline check ---------- */

export interface OfflineRoster {
  roster: OfflineRosterDto;
  byHash: Map<string, RosterTicket>;
  qrKey: CryptoKey;
  generatedAt: string;
}

async function indexRoster(roster: OfflineRosterDto, generatedAt: string): Promise<OfflineRoster> {
  const qrKey = await crypto.subtle.importKey("raw", b64ToBytes(roster.qr.key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return { roster, byHash: new Map(roster.tickets.map((t) => [t.codeHash, t])), qrKey, generatedAt };
}

export type OfflineCheck =
  | { ok: true; ticket: RosterTicket }
  | { ok: false; reason: string; ticket?: RosterTicket };

const constantEq = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Checks a scanned payload / typed code against the roster (backend admission order). */
export async function checkOffline(r: OfflineRoster, input: string, admittedHere: Set<string>, now = new Date()): Promise<OfflineCheck> {
  if (new Date(r.roster.authorizedUntil) <= now) return { ok: false, reason: "Offline access for this device has expired. Go online to scan." };
  const raw = input.trim();
  let code: string;
  if (!raw.includes("|")) code = raw.toUpperCase();
  else {
    const parts = raw.split("|");
    if (parts[0] === "NEST2" && parts.length === 5) {
      const [, ticketId, eventId, c, sig] = parts;
      if (eventId !== r.roster.eventId) return { ok: false, reason: "This ticket belongs to a different event." };
      const expected = bytesToB64Url(await crypto.subtle.sign("HMAC", r.qrKey, utf8(`${ticketId}|${eventId}|${c}`))).slice(0, 22);
      if (!constantEq(expected, sig)) return { ok: false, reason: "This QR code's signature is not valid." };
      code = c;
    } else {
      if (parts[2] && parts[2] !== r.roster.eventId) return { ok: false, reason: "This ticket belongs to a different event." };
      code = parts[parts.length - 1];
    }
  }
  const ticket = r.byHash.get(await sha256Hex(code));
  if (!ticket) return { ok: false, reason: "No ticket with this code in the downloaded roster. Refresh the roster if it was just sold." };
  if (ticket.revoked) return { ok: false, reason: "This ticket was revoked and is no longer valid.", ticket };
  if (ticket.refunded) return { ok: false, reason: "This ticket was refunded and is no longer valid.", ticket };
  if (ticket.refundPending) return { ok: false, reason: "A refund is pending for this ticket, so it can't be checked in.", ticket };
  if (ticket.checkedIn) return { ok: false, reason: "Already checked in (before the roster was downloaded).", ticket };
  if (admittedHere.has(ticket.id)) return { ok: false, reason: "Already admitted on this device.", ticket };
  if (ticket.validFrom && now < new Date(ticket.validFrom)) return { ok: false, reason: `This ticket is only valid from ${when(ticket.validFrom)}.`, ticket };
  if (ticket.validUntil && now >= new Date(ticket.validUntil)) return { ok: false, reason: `This ticket expired on ${when(ticket.validUntil)}.`, ticket };
  return { ok: true, ticket };
}

/* ---------- online flag ---------- */

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
const noopSubscribe = () => () => {};

/* ---------- hook ---------- */

export type OfflineAdmission = { ok: true; holderName: string; ticketTypeName: string; queued: number } | { ok: false; reason: string; code: string };

const SYNC_BATCH = 500;

/**
 * State of offline scanning for one event on this browser: registration, decrypted roster, admission queue
 * and sync. Online scanning stays the default; `active` turns local checks on.
 */
export function useOfflineScanner(eventId: string) {
  const online = useOnline();
  const supported = useSyncExternalStore(noopSubscribe, cryptoReady, () => false);
  const [reg, setReg] = useState<DeviceRegistration | null>(null);
  const [roster, setRoster] = useState<OfflineRoster | null>(null);
  const [queue, setQueue] = useState<QueueState>(EMPTY_QUEUE);
  const [active, setActiveState] = useState(false);
  const [busy, setBusy] = useState<"register" | "roster" | "sync" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const syncing = useRef(false);

  // restore registration, queue and the stored (encrypted) roster
  useEffect(() => {
    let alive = true;
    const r = read<DeviceRegistration>(regKey(eventId));
    const q = readQueue(eventId);
    const enc = read<EncryptedRosterDto>(rosterKey(eventId));
    Promise.resolve().then(async () => {
      if (!alive) return;
      setReg(r);
      setQueue(q);
      if (r && enc && cryptoReady()) {
        try {
          const dec = await decryptRoster(enc, r.deviceKey);
          const idx = await indexRoster(dec, enc.generatedAt);
          if (alive) setRoster(idx);
        } catch {
          // key rotated or data corrupted: a fresh download fixes it
          write(rosterKey(eventId), null);
        }
      }
    });
    return () => {
      alive = false;
    };
  }, [eventId]);

  const saveQueue = useCallback(
    (q: QueueState) => {
      write(queueKey(eventId), q);
      setQueue(q);
    },
    [eventId],
  );

  const register = async (name?: string) => {
    setBusy("register");
    setError(null);
    try {
      const id = deviceId();
      const r = await api.tickets.registerDevice(eventId, id, name?.trim() || undefined);
      const next: DeviceRegistration = {
        deviceId: r.deviceId,
        deviceKey: r.deviceKey,
        authorizedUntil: r.authorizedUntil,
        name: name?.trim() || undefined,
        salt: r.encryption?.salt ?? eventId,
        info: r.encryption?.info ?? "nest-roster-v1",
      };
      write(regKey(eventId), next);
      // re-registering rotates the key: the stored roster can't be decrypted any more
      write(rosterKey(eventId), null);
      setRoster(null);
      setReg(next);
      return next;
    } catch (e) {
      setError(isApiError(e, "DEVICE_IN_USE") ? "This browser is registered to another team member for this event." : errorMessage(e));
      throw e;
    } finally {
      setBusy(null);
    }
  };

  const downloadRoster = async (registration = reg) => {
    if (!registration) return;
    setBusy("roster");
    setError(null);
    try {
      const enc = await api.tickets.roster(eventId, registration.deviceId);
      const dec = await decryptRoster(enc, registration.deviceKey);
      if (dec.eventId !== eventId) throw new Error("The roster belongs to another event");
      const idx = await indexRoster(dec, enc.generatedAt);
      if (!write(rosterKey(eventId), enc)) setError("The roster is too big to keep in this browser's storage; it works until you reload the page.");
      setRoster(idx);
      // admissions still waiting for sync keep blocking re-entry; synced ones are in the roster now
      return idx;
    } catch (e) {
      if (isApiError(e, "DEVICE_NOT_AUTHORIZED")) {
        write(regKey(eventId), null);
        setReg(null);
        setError("This browser is no longer authorized (revoked or expired). Register it again.");
      } else setError(errorMessage(e));
      throw e;
    } finally {
      setBusy(null);
    }
  };

  /** POST /events/:id/scan/sync with every queued admission (batches of 500, ordered by sequence). */
  const sync = useCallback(async (): Promise<OfflineSyncResultDto["results"] | null> => {
    const r = read<DeviceRegistration>(regKey(eventId));
    const q = readQueue(eventId);
    if (!r || !q.scans.length || syncing.current) return null;
    syncing.current = true;
    setBusy("sync");
    setError(null);
    const results: OfflineSyncResultDto["results"] = [];
    try {
      const ordered = [...q.scans].sort((a, b) => a.sequence - b.sequence);
      for (let i = 0; i < ordered.length; i += SYNC_BATCH) {
        const batch = ordered.slice(i, i + SYNC_BATCH).map(({ scanId, code, scannedAt, sequence }) => ({ scanId, code, scannedAt, sequence }));
        const res = await api.tickets.sync(eventId, r.deviceId, batch);
        results.push(...res.results);
      }
      const done = new Set(results.map((x) => x.scanId));
      const cur = readQueue(eventId);
      saveQueue({
        ...cur,
        scans: cur.scans.filter((s) => !done.has(s.scanId)),
        lastSyncAt: new Date().toISOString(),
        rejected: results.filter((x) => x.outcome !== "accepted"),
        accepted: results.filter((x) => x.outcome === "accepted").length,
      });
      return results;
    } catch (e) {
      if (isApiError(e, "DEVICE_NOT_AUTHORIZED")) setError("This browser is no longer authorized to sync. Ask a manager, then register it again.");
      else setError(errorMessage(e));
      return null;
    } finally {
      syncing.current = false;
      setBusy(null);
    }
  }, [eventId, saveQueue]);

  /** Local admission: check against the roster and queue it; syncs right away when online. */
  const admit = async (code: string): Promise<OfflineAdmission> => {
    if (!roster) return { ok: false, reason: "Download the roster first.", code };
    const q = readQueue(eventId);
    const admittedHere = new Set(q.scans.map((s) => s.ticketId));
    const out = await checkOffline(roster, code, admittedHere);
    if (!out.ok) return { ok: false, reason: out.reason, code };
    const next: QueueState = {
      ...q,
      sequence: q.sequence + 1,
      scans: [
        ...q.scans,
        {
          scanId: crypto.randomUUID(),
          code: code.trim(),
          scannedAt: new Date().toISOString(),
          sequence: q.sequence + 1,
          ticketId: out.ticket.id,
          holderName: out.ticket.holderName,
          ticketTypeName: out.ticket.ticketTypeName,
        },
      ],
    };
    saveQueue(next);
    return { ok: true, holderName: out.ticket.holderName || "Guest", ticketTypeName: out.ticket.ticketTypeName, queued: next.scans.length };
  };

  // back online (or every 30 s while online) → upload the queue
  const pending = queue.scans.length;
  useEffect(() => {
    if (!online || !pending || !reg) return;
    const t = window.setTimeout(() => void sync(), 1500);
    const iv = window.setInterval(() => void sync(), 30_000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(iv);
    };
  }, [online, pending, reg, sync]);

  /** Forget this browser's registration for the event (after a manager revoked it). */
  const forget = () => {
    write(regKey(eventId), null);
    write(rosterKey(eventId), null);
    setReg(null);
    setRoster(null);
    setActiveState(false);
  };

  return {
    online,
    reg,
    roster,
    queue,
    pending,
    busy,
    error,
    /** Offline checks on (only with a roster). */
    active: active && !!roster,
    setActive: (v: boolean) => setActiveState(v),
    register,
    downloadRoster,
    sync,
    admit,
    forget,
    supported,
  };
}

export type OfflineScanner = ReturnType<typeof useOfflineScanner>;
