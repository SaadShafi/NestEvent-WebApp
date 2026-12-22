"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, errorMessage } from "@/lib/api";
import { onRealtime, realtime } from "@/lib/api/realtime";
import { eventRole } from "@/lib/team-role";
import type { EventItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { IconCheckCircle, IconWarn } from "@/components/ui/icons";
import { scanTicket, stamp, useLoad, type ScanOutcome } from "../_lib/event-ops";
import { IconCamera, IconKeypad, IconScan, OpsPage } from "../_lib/ops-ui";
import { useOfflineScanner, type OfflineAdmission } from "./offline";
import { OfflinePanel, OfflineResultCard } from "./offline-panel";

/* The Barcode Detection API isn't in TypeScript's DOM lib yet. */
interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

const detectorCtor = () => (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
const noopSubscribe = () => () => {};

type CamState = "idle" | "starting" | "live" | "denied" | "error" | "unsupported";

const IconBolt = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" />
  </svg>
);

export function ScanTickets({ id }: { id: string }) {
  return (
    <OpsPage id={id} title="Scan Ticket" doorManager>
      {(event) => <Scanner event={event} />}
    </OpsPage>
  );
}

/** Scan Ticket — camera QR scanner (BarcodeDetector) with manual entry; a hit opens the holder's Ticket screen (Figma). */
function Scanner({ event }: { event: EventItem }) {
  const toast = useToast();
  const router = useRouter();
  const canDetect = useSyncExternalStore(noopSubscribe, () => !!detectorCtor(), () => false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const pausedRef = useRef(false);
  const lastRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const handleRef = useRef<(code: string) => void>(() => {});

  const [cam, setCam] = useState<CamState>("idle");
  const [torch, setTorch] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [result, setResult] = useState<ScanOutcome | null>(null);
  const [offlineResult, setOfflineResult] = useState<OfflineAdmission | null>(null);
  // EVT-09: offline scanning against a downloaded roster (online scanning stays the default)
  const offline = useOfflineScanner(event.id);
  const offlineRef = useRef(offline);
  useEffect(() => {
    offlineRef.current = offline;
  });
  const [checking, setChecking] = useState(false);
  const busyRef = useRef(false);

  // live check-in counts: GET /events/:id/scan/stats + socket scan:update in the door room
  const statsRes = useLoad(event.id, () => api.tickets.scanStats(event.id));
  const { reload: reloadCounts, setData: setStats } = statsRes;
  // recent check-ins: GET /events/:id/tickets?tab=scanned, newest first
  const recentRes = useLoad(event.id, () => api.tickets.ofEvent(event.id, { tab: "scanned", limit: 100 }));
  const { reload: reloadRecent } = recentRes;
  const reloadStats = useCallback(() => {
    reloadCounts();
    reloadRecent();
  }, [reloadCounts, reloadRecent]);
  const recent = (recentRes.data?.data ?? [])
    .filter((t) => t.scannedAt)
    .sort((a, b) => (a.scannedAt! < b.scannedAt! ? 1 : -1))
    .slice(0, 5)
    .map((t) => ({ key: t.id, name: t.holderName || t.ticketTypeName, at: t.scannedAt! }));
  useEffect(() => {
    realtime.joinDoor(event.id);
    const off = onRealtime("scan:update", (p) => {
      if (p.eventId && p.eventId !== event.id) return;
      const scanned = typeof p.scanned === "number" ? p.scanned : undefined;
      const total = typeof p.total === "number" ? p.total : undefined;
      if (scanned != null && total != null) {
        setStats((s) => ({ ...s, scanned, total }));
        reloadRecent();
      } else reloadStats();
    });
    return () => {
      off();
      realtime.leaveDoor(event.id);
    };
  }, [event.id, reloadStats, reloadRecent, setStats]);
  const stats = {
    checked: Number(statsRes.data?.scanned ?? statsRes.data?.checkedIn ?? 0),
    total: Number(statsRes.data?.total ?? 0),
  };

  const handle = useCallback(
    async (raw: string) => {
      const value = raw.trim();
      if (!value) return toast("Enter a ticket code", "error");
      if (busyRef.current) return;
      busyRef.current = true;
      setChecking(true);
      try {
        const off = offlineRef.current;
        if (off.active) {
          // local check against the roster; the admission is queued and synced when online
          const local = await off.admit(value);
          setResult(null);
          setOfflineResult(local);
          toast(local.ok ? `Admitted offline · ${local.holderName}` : local.reason, local.ok ? "success" : "error");
          return;
        }
        const out = await scanTicket(event.id, value);
        setOfflineResult(null);
        setResult(out);
        if (out.state === "invalid") {
          toast(out.reason, "error");
          return;
        }
        if (out.state === "already") toast(`Already scanned ${stamp(out.scannedAt)}`, "error");
        else {
          toast("Ticket checked in", "success");
          reloadStats();
        }
        pausedRef.current = true;
        router.push(`/organizer/events/${event.id}/ticket/${out.ticket.orderId}`);
      } catch (e) {
        toast(errorMessage(e), "error");
      } finally {
        busyRef.current = false;
        setChecking(false);
      }
    },
    [toast, router, event.id, reloadStats],
  );

  // camera detections go through the same handler (was never wired: detected codes were dropped)
  useEffect(() => {
    handleRef.current = (c) => void handle(c);
  }, [handle]);

  const stop = useCallback(() => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setTorch(null);
    setCam("idle");
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCam("unsupported");
      return;
    }
    setCam("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error("no video element");
      video.srcObject = stream;
      await video.play();
      setCam("live");

      const track = stream.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
      setTorch(caps.torch ? false : null);

      const Ctor = detectorCtor();
      if (!Ctor) return;
      const detector = new Ctor({ formats: ["qr_code"] });
      let busy = false;
      timerRef.current = window.setInterval(async () => {
        if (busy || pausedRef.current || video.readyState < 2) return;
        busy = true;
        try {
          const found = await detector.detect(video);
          const value = found[0]?.rawValue;
          const now = Date.now();
          // Ignore the same code while it's still in front of the lens.
          if (value && (value !== lastRef.current.code || now - lastRef.current.at > 3000)) {
            lastRef.current = { code: value, at: now };
            handleRef.current(value);
          }
        } catch {
          /* frame not ready */
        } finally {
          busy = false;
        }
      }, 350);
    } catch (e) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      const name = e instanceof DOMException ? e.name : "";
      setCam(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      toast("Torch is not available on this camera", "error");
    }
  };

  const submitManual = () => {
    void handle(code);
    setCode("");
  };

  const live = cam === "live";

  return (
    <div className="flex flex-col gap-8">
      <p className="-mt-2 text-[15px] text-dim">{event.title}</p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
        {/* Camera */}
        <div className="flex flex-col gap-4">
          <div className="relative mx-auto aspect-square w-full max-w-[560px] overflow-hidden rounded-[28px] bg-black">
            <video ref={videoRef} playsInline muted className={cn("absolute inset-0 h-full w-full object-cover", !live && "invisible")} />

            {live ? (
              <>
                <div className="pointer-events-none absolute inset-0 grid place-items-center">
                  <div className="relative h-[62%] w-[62%]">
                    {["left-0 top-0 border-l-4 border-t-4 rounded-tl-[14px]", "right-0 top-0 border-r-4 border-t-4 rounded-tr-[14px]", "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-[14px]", "bottom-0 right-0 border-b-4 border-r-4 rounded-br-[14px]"].map((c) => (
                      <span key={c} className={cn("absolute h-10 w-10 border-accent", c)} />
                    ))}
                  </div>
                </div>
                <span className="absolute inset-x-4 bottom-4 mx-auto w-fit max-w-[calc(100%-2rem)] rounded-full bg-black/55 px-4 py-2 text-center text-xs text-text backdrop-blur sm:text-sm">
                  {canDetect ? "Align the QR code within the frame" : "This browser can't read QR codes from the camera. Enter the code manually."}
                </span>
                {torch !== null && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    className={cn(
                      "absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-black/45 backdrop-blur transition",
                      torch ? "text-accent" : "text-text",
                    )}
                    aria-label={torch ? "Turn torch off" : "Turn torch on"}
                  >
                    <IconBolt />
                  </button>
                )}
              </>
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
                <span className="grid h-[76px] w-[76px] place-items-center rounded-full bg-accent/15 text-accent">
                  {cam === "denied" || cam === "error" || cam === "unsupported" ? <IconWarn size={32} /> : <IconScan size={34} />}
                </span>
                <p className="max-w-[300px] text-sm text-muted">
                  {cam === "denied"
                    ? "Camera access was blocked. Allow it in your browser's site settings, or enter the ticket code instead."
                    : cam === "unsupported"
                      ? "This browser can't open the camera here. Enter the ticket code instead."
                      : cam === "error"
                        ? "We couldn't start the camera. Check that no other app is using it, or enter the code instead."
                        : "Nest needs camera access to read attendee QR codes at the door."}
                </p>
                {cam !== "unsupported" && (
                  <Button variant="primary" onClick={start} loading={cam === "starting"} icon={<IconCamera size={18} />}>
                    {cam === "denied" || cam === "error" ? "Try Again" : "Start Camera"}
                  </Button>
                )}
              </div>
            )}
          </div>
          {live && (
            <div className="mx-auto flex w-full max-w-[560px] justify-center">
              <Button variant="ghost" size="sm" onClick={stop}>
                Stop Camera
              </Button>
            </div>
          )}
        </div>

        {/* Manual entry + status */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 rounded-[24px] bg-surface-2 p-5">
            <span className="text-sm text-dim">Checked in</span>
            <span className="font-display text-[32px] font-bold leading-none text-text">
              {stats.checked}
              <span className="text-[20px] text-dim"> / {stats.total}</span>
            </span>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-accent-gradient transition-all" style={{ width: `${stats.total ? (stats.checked / stats.total) * 100 : 0}%` }} />
            </div>
          </div>

          <form
            className="flex flex-col gap-3 rounded-[24px] bg-surface-2 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              submitManual();
            }}
          >
            <label htmlFor="ticket-code" className="flex items-center gap-2 text-[15px] font-medium text-text">
              <IconKeypad size={16} className="text-accent" />
              Enter code manually
            </label>
            <Input
              id="ticket-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="NEST-XXXXXXXXXX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
            <Button type="submit" variant="white" block loading={checking}>
              Check Ticket
            </Button>
          </form>

          {offlineResult ? <OfflineResultCard result={offlineResult} /> : result && <ResultCard result={result} />}

          <OfflinePanel eventId={event.id} offline={offline} manager={eventRole(event) !== "Door Manager"} />

          {recent.length > 0 && (
            <div className="flex flex-col gap-3 rounded-[24px] bg-surface-2 p-5">
              <span className="text-[15px] font-medium text-text">Recent scans</span>
              <ul className="flex flex-col gap-2">
                {recent.map((r) => (
                  <li key={r.key} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-text">{r.name}</span>
                    <span className="shrink-0 text-xs text-dim">{stamp(r.at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

    </div>
  );
}

function ResultCard({ result, compact }: { result: ScanOutcome; compact?: boolean }) {
  const tone = result.state === "valid" ? "success" : result.state === "already" ? "accent" : "danger";
  const title = result.state === "valid" ? "Valid ticket" : result.state === "already" ? "Already scanned" : "Invalid ticket";
  const sub =
    result.state === "invalid"
      ? result.reason
      : result.state === "already"
        ? `${result.ticket.ticketTypeName} · first scanned ${stamp(result.scannedAt)}`
        : `${result.ticket.ticketTypeName} · checked in`;
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-3 rounded-[20px] border p-4",
        tone === "success" && "border-success/30 bg-success/10 text-success",
        tone === "accent" && "border-accent/30 bg-accent/10 text-accent",
        tone === "danger" && "border-danger/30 bg-danger/10 text-danger",
      )}
    >
      {result.state === "valid" ? <IconCheckCircle size={22} className="shrink-0" /> : <IconWarn size={22} className="shrink-0" />}
      <div className="flex min-w-0 flex-col">
        <span className="text-[15px] font-semibold">{title}</span>
        {!compact && result.state !== "invalid" && <span className="truncate text-sm text-text">{result.holderName}</span>}
        <span className="break-words text-xs text-muted">{sub}</span>
        {result.state === "invalid" && result.code && <span className="mt-1 break-all font-mono text-xs text-dim">{result.code}</span>}
      </div>

    </div>
  );
}
