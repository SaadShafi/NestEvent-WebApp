"use client";

import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { ScanConflictDto, ScannerDeviceDto } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Toggle } from "@/components/ui/form";
import { IconCheckCircle, IconWarn } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { stamp, useLoad } from "../_lib/event-ops";
import { StatusPill } from "../_lib/ops-ui";
import type { OfflineAdmission, OfflineScanner } from "./offline";

const OUTCOME: Record<string, string> = {
  accepted: "Accepted",
  duplicate: "Duplicate",
  revoked: "Not valid",
  invalid: "Invalid",
  expired: "Outside validity",
};

/** Result of a local (offline) check, shown like the online ResultCard. */
export function OfflineResultCard({ result }: { result: OfflineAdmission }) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-[20px] border p-4",
        result.ok ? "border-success/30 bg-success/10 text-success" : "border-danger/30 bg-danger/10 text-danger",
      )}
    >
      {result.ok ? <IconCheckCircle size={22} className="shrink-0" /> : <IconWarn size={22} className="shrink-0" />}
      <div className="flex min-w-0 flex-col">
        <span className="text-[15px] font-semibold">{result.ok ? "Admitted offline" : "Not admitted"}</span>
        {result.ok && <span className="truncate text-sm text-text">{result.holderName}</span>}
        <span className="break-words text-xs text-muted">
          {result.ok ? `${result.ticketTypeName} · ${result.queued} waiting to sync` : result.reason}
        </span>
        {!result.ok && <span className="mt-1 break-all font-mono text-xs text-dim">{result.code}</span>}
      </div>
    </div>
  );
}

/**
 * Offline mode (EVT-09): register this browser as a door device, download the encrypted roster, toggle local
 * checks, sync queued admissions, review conflicts and (managers) list / revoke devices.
 */
export function OfflinePanel({ eventId, offline, manager }: { eventId: string; offline: OfflineScanner; manager: boolean }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [showConflicts, setShowConflicts] = useState(false);
  const { reg, roster, queue, pending, busy, online } = offline;
  const me = reg?.deviceId;

  // GET /events/:id/scan/conflicts (offline scans the server did not accept)
  const conflicts = useLoad(showConflicts ? `${eventId}:conflicts:${queue.lastSyncAt ?? ""}` : null, () => api.tickets.conflicts(eventId, { limit: 50 }));
  // GET /events/:id/scan/devices (owner / Event Manager)
  const devices = useLoad<ScannerDeviceDto[]>(manager ? `${eventId}:devices:${reg?.deviceId ?? ""}:${roster?.generatedAt ?? ""}` : null, () => api.tickets.devices(eventId));
  const [revoking, setRevoking] = useState<string | null>(null);

  const register = async () => {
    try {
      const r = await offline.register(name || `Web browser · ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })}`);
      toast("This browser is registered as a door device", "success");
      await offline.downloadRoster(r).then(
        (idx) => idx && toast(`Roster downloaded: ${idx.roster.tickets.length} tickets`, "success"),
        () => {},
      );
    } catch {
      /* shown in the panel */
    }
  };

  const refresh = async () => {
    try {
      // upload first so the new roster already knows this device's admissions
      if (pending && online) await offline.sync();
      const idx = await offline.downloadRoster();
      if (idx) toast(`Roster updated: ${idx.roster.tickets.length} tickets`, "success");
    } catch {
      /* shown in the panel */
    }
  };

  const syncNow = async () => {
    const res = await offline.sync();
    if (!res) return;
    const bad = res.filter((r) => r.outcome !== "accepted").length;
    toast(bad ? `${res.length - bad} synced · ${bad} not accepted (see conflicts)` : `${res.length} admission${res.length === 1 ? "" : "s"} synced`, bad ? "error" : "success");
  };

  const revoke = async (d: ScannerDeviceDto) => {
    if (d.deviceId === me && pending) return toast("Sync this browser's admissions before revoking it", "error");
    setRevoking(d.deviceId);
    try {
      await api.tickets.revokeDevice(eventId, d.deviceId);
      if (d.deviceId === me) offline.forget();
      toast("Device revoked: its roster and sync stop working", "success");
      devices.reload();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setRevoking(null);
    }
  };

  const date = (iso?: string) => (iso ? stamp(iso) : "never");

  return (
    <section className="flex flex-col gap-4 rounded-[24px] bg-surface-2 p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 flex-col">
          <span className="text-[15px] font-medium text-text">Offline mode</span>
          <span className="text-xs text-dim">
            {offline.active ? "Checking tickets on this device" : "Scan without internet using a downloaded roster"}
            {!online && " · You're offline"}
          </span>
        </span>
        <Toggle checked={offline.active} onChange={offline.setActive} disabled={!roster} label="Offline mode" />
      </div>

      {!offline.supported ? (
        <p className="text-xs text-dim">Offline scanning needs a secure (https) connection in a recent browser.</p>
      ) : !reg ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">Register this browser as a door device to download an encrypted guest list for offline check-in.</p>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Device name, eg Front door laptop" aria-label="Device name" />
          <Button variant="white" block loading={busy === "register"} disabled={!online} onClick={() => void register()}>
            Register this browser
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-text">{reg.name || "This browser"}</span>
              <span className="text-xs text-dim">Authorized until {stamp(reg.authorizedUntil)}</span>
            </span>
            <StatusPill label="Registered" tone="success" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 flex-col">
              <span className="text-text">{roster ? `${roster.roster.tickets.length} tickets in roster` : "No roster yet"}</span>
              <span className="text-xs text-dim">{roster ? `Downloaded ${stamp(roster.generatedAt)}` : "Download it before doors open"}</span>
            </span>
            <Button size="sm" variant="ghost" loading={busy === "roster"} disabled={!online || !!busy} onClick={() => void refresh()}>
              {roster ? "Refresh" : "Download"}
            </Button>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 flex-col">
              <span className="text-text">{pending ? `${pending} admission${pending === 1 ? "" : "s"} waiting to sync` : "All admissions synced"}</span>
              <span className="text-xs text-dim">
                {queue.lastSyncAt ? `Last sync ${stamp(queue.lastSyncAt)} · ${queue.accepted} accepted` : "Not synced yet"}
                {queue.rejected.length ? ` · ${queue.rejected.length} not accepted` : ""}
              </span>
            </span>
            <Button size="sm" variant="ghost" loading={busy === "sync"} disabled={!online || !pending || !!busy} onClick={() => void syncNow()}>
              Sync now
            </Button>
          </div>
          {queue.rejected.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-[16px] bg-surface px-3 py-2 text-xs">
              {queue.rejected.slice(0, 5).map((r) => (
                <li key={r.scanId} className="flex justify-between gap-3">
                  <span className="text-danger">{OUTCOME[r.outcome] ?? r.outcome}</span>
                  <span className="min-w-0 truncate text-right text-dim">{r.reason || (r.conflictWith?.startsWith("online:") ? "Scanned online first" : "Scanned on another device first")}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {offline.error && <p className="text-xs text-danger">{offline.error}</p>}

      {reg && (
        <button type="button" onClick={() => setShowConflicts((v) => !v)} className="self-start text-xs font-medium text-accent hover:underline">
          {showConflicts ? "Hide conflicts" : "Show conflicts"}
        </button>
      )}
      {showConflicts &&
        (conflicts.loading ? (
          <p className="text-xs text-dim">Loading…</p>
        ) : conflicts.error ? (
          <p className="text-xs text-danger">{errorMessage(conflicts.error)}</p>
        ) : !conflicts.data?.data.length ? (
          <p className="text-xs text-dim">No conflicts. Every offline admission was accepted.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {conflicts.data.data.map((c: ScanConflictDto) => (
              <li key={c.scanId} className="flex flex-col rounded-[16px] bg-surface px-3 py-2 text-xs">
                <span className="flex justify-between gap-3">
                  <span className="font-medium text-danger">{OUTCOME[c.outcome] ?? c.outcome}</span>
                  <span className="text-dim">{stamp(c.scannedAt)}</span>
                </span>
                <span className="truncate text-dim">
                  {c.reason || (c.conflictWith?.startsWith("online:") ? "Scanned online first" : "Scanned on another device first")}
                  {c.deviceId === me ? " · this browser" : ""}
                </span>
              </li>
            ))}
          </ul>
        ))}

      {manager && (
        <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
          <span className="text-xs font-medium text-muted">Door devices</span>
          {devices.loading ? (
            <p className="text-xs text-dim">Loading…</p>
          ) : !devices.data?.length ? (
            <p className="text-xs text-dim">{devices.error ? errorMessage(devices.error) : "No devices registered for this event."}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {devices.data.map((d) => (
                <li key={d.deviceId} className="flex items-center gap-3 text-xs">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm text-text">
                      {d.name || d.deviceId}
                      {d.deviceId === me && <span className="text-dim"> · this browser</span>}
                    </span>
                    <span className="truncate text-dim">
                      {d.revokedAt ? `Revoked ${stamp(d.revokedAt)}${d.revokeReason ? ` · ${d.revokeReason.replace(/_/g, " ")}` : ""}` : `Roster ${date(d.lastRosterAt)} · sync ${date(d.lastSyncAt)}`}
                    </span>
                  </span>
                  {!d.revokedAt && (
                    <Button size="sm" variant="ghost" loading={revoking === d.deviceId} disabled={!!revoking} onClick={() => void revoke(d)}>
                      Revoke
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
