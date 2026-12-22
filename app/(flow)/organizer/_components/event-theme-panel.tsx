"use client";

import { useState } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import type { EventThemeDto } from "@/lib/api/types";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

type Key = "primary" | "secondary" | "accent" | "onPrimary";
const SLOTS: { key: Key; label: string }[] = [
  { key: "primary", label: "Primary" },
  { key: "secondary", label: "Secondary" },
  { key: "accent", label: "Accent" },
  { key: "onPrimary", label: "Text" },
];
const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Event page colours (W6). "Match flyer" = POST /events/:id/theme/extract (auto colours from the flyer / cover);
 * picking a colour = PATCH /events/:id/theme (becomes manual and is kept when the flyer changes).
 * Theme writes don't bump the event version, so they never conflict with wizard edits.
 */
export function EventThemePanel({ eventId, initial, hasImage }: { eventId: string; initial?: EventThemeDto | null; hasImage: boolean }) {
  const toast = useToast();
  const [theme, setTheme] = useState<EventThemeDto>(initial ?? {});
  const [busy, setBusy] = useState<"extract" | Key | null>(null);
  // colours being picked (committed with PATCH when the picker closes)
  const [picking, setPicking] = useState<Partial<Record<Key, string>>>({});
  const shown: EventThemeDto = { ...theme, ...picking };

  const extract = async () => {
    setBusy("extract");
    try {
      setTheme(await api.events.extractTheme(eventId));
      toast("Colours matched to your flyer", "success");
    } catch (e) {
      toast(
        isApiError(e, "NO_IMAGE") ? "Upload a flyer or cover first" : isApiError(e, "THEME_EXTRACTION_FAILED") ? "We couldn't read colours from this image" : errorMessage(e),
        "error",
      );
    } finally {
      setBusy(null);
    }
  };

  const pick = async (key: Key, value: string) => {
    const clear = () =>
      setPicking((p) => {
        const next = { ...p };
        delete next[key];
        return next;
      });
    if (!HEX.test(value) || theme[key]?.toLowerCase() === value.toLowerCase()) return clear();
    setBusy(key);
    try {
      setTheme(await api.events.setTheme(eventId, { [key]: value }));
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      clear();
      setBusy(null);
    }
  };

  const set = SLOTS.some((s) => shown[s.key]);

  return (
    <div className="flex flex-col gap-4 rounded-[24px] bg-surface-2 px-5 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex flex-col">
          <h3 className="text-[19px] font-semibold text-text">Event Theme</h3>
          <span className="text-xs text-dim">
            {!set ? "Colours for your event page" : shown.source === "manual" ? "Custom colours" : "Matched to your flyer"}
          </span>
        </span>
        <Button size="sm" variant="white" loading={busy === "extract"} disabled={!hasImage || (!!busy && busy !== "extract")} onClick={() => void extract()}>
          Match flyer
        </Button>
      </div>
      <div className="grid grid-cols-4 gap-3">
        {SLOTS.map((s) => (
          <label key={s.key} className="flex cursor-pointer flex-col items-center gap-2 text-center">
            <span
              className="relative h-12 w-12 overflow-hidden rounded-full border border-white/15"
              style={{ background: shown[s.key] ?? "transparent" }}
            >
              {!shown[s.key] && <span className="absolute inset-0 grid place-items-center text-lg text-dim">+</span>}
              <input
                type="color"
                aria-label={`${s.label} colour`}
                value={shown[s.key] ?? "#ff6b00"}
                disabled={!!busy}
                onChange={(e) => setPicking((p) => ({ ...p, [s.key]: e.target.value }))}
                onBlur={(e) => void pick(s.key, e.target.value)}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </span>
            <span className="text-[11px] text-dim">{s.label}</span>
          </label>
        ))}
      </div>
      {shown.primary && (
        <div className="flex items-center justify-between rounded-[18px] px-4 py-3 text-sm font-medium" style={{ background: shown.primary, color: shown.onPrimary ?? "#fff" }}>
          <span>Preview</span>
          {shown.accent && <span className="h-5 w-5 rounded-full" style={{ background: shown.accent }} />}
        </div>
      )}
      {!hasImage && <p className="text-xs text-dim">Upload a flyer in Event Details to match its colours automatically.</p>}
    </div>
  );
}
