"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage, fromCents, isApiError } from "@/lib/api";
import { trackingFromApi } from "@/lib/api/mappers";
import type { TrackingPerformanceDto } from "@/lib/api/types";
import { compact, money } from "@/lib/data";
import { conversion } from "@/lib/marketing";
import type { EventItem } from "@/lib/types";
import { copyText } from "@/lib/utils";
import { LineChart } from "@/app/(app)/dashboard/_components/charts";
import { Button } from "@/components/ui/button";
import { IconTrash } from "@/components/ui/icons";
import { EmptyState, Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useLoad } from "../../_lib/event-ops";
import { LoadState, OpsPage } from "../../_lib/ops-ui";
import { MiniStat, SourceIcon } from "../../_lib/marketing-ui";
import { ChoicePills } from "../../../new/_lib/wizard-ui";

type Range = "7" | "30" | "90" | "all";
const PERIOD: Record<Range, "7d" | "30d" | "90d" | "all"> = { "7": "7d", "30": "30d", "90": "90d", all: "all" };

/** clicksByDay entries come as { date, clicks } or "YYYY-MM-DD:n" / "YYYY-MM-DD=n" strings. */
function dailyClicks(list: TrackingPerformanceDto["clicksByDay"]) {
  return (list ?? []).flatMap((d) => {
    if (typeof d === "object" && d) return [{ date: String(d.date), clicks: Number(d.clicks) || 0 }];
    if (typeof d !== "string") return [];
    try {
      const o = JSON.parse(d) as { date?: string; clicks?: number };
      if (o && typeof o === "object" && o.date) return [{ date: o.date, clicks: Number(o.clicks) || 0 }];
    } catch {
      /* not JSON */
    }
    const m = d.match(/^(\d{4}-\d{2}-\d{2})\s*[:=,|]\s*(\d+)$/);
    return m ? [{ date: m[1], clicks: Number(m[2]) }] : [];
  });
}

const dayLabel = (date: string, withWeekday: boolean) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-US", withWeekday ? { weekday: "short" } : { month: "short", day: "numeric" });

/** Daily clicks → at most ~14 chart points (longer periods are summed per bucket). */
function chartOf(list: TrackingPerformanceDto["clicksByDay"]) {
  const days = dailyClicks(list).sort((a, b) => (a.date < b.date ? -1 : 1));
  const size = Math.max(1, Math.ceil(days.length / 14));
  const labels: string[] = [];
  const values: number[] = [];
  for (let i = 0; i < days.length; i += size) {
    const chunk = days.slice(i, i + size);
    labels.push(dayLabel(chunk[0].date, days.length <= 7));
    values.push(chunk.reduce((n, d) => n + d.clicks, 0));
  }
  return { labels, values, total: values.reduce((a, b) => a + b, 0) };
}

/** Figma "Link Performance": header + Copy Link, Clicks / Sales / Revenue / Conversion, range pills, clicks chart, delete. */
export function LinkPerformance({ id, linkId }: { id: string; linkId: string }) {
  return <OpsPage id={id} width="lg">{(event) => <Performance event={event} linkId={linkId} />}</OpsPage>;
}

function Performance({ event, linkId }: { event: EventItem; linkId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [range, setRange] = useState<Range>("all");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<"toggle" | "delete" | null>(null);
  const back = `/organizer/events/${event.id}/tracking-links`;

  // GET /tracking-links/:id?period=7d|30d|90d|all
  const res = useLoad<TrackingPerformanceDto>(`${linkId}:${range}`, () => api.trackingLinks.performance(linkId, PERIOD[range]));
  const [last, setLast] = useState<TrackingPerformanceDto | null>(null);
  if (res.data && res.data !== last) setLast(res.data);
  const perf = res.data ?? last;

  if (!perf) {
    if (res.loading) return <LoadState loading />;
    return <EmptyState title="Tracking link not found" sub={res.error ? errorMessage(res.error) : undefined} action={<Button href={back}>All tracking links</Button>} />;
  }

  const link = trackingFromApi(perf);
  const stats = perf.periodStats;
  const chart = chartOf(perf.clicksByDay);
  const date = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");

  // POST /tracking-links/:id/activate | deactivate
  const toggle = async () => {
    setBusy("toggle");
    try {
      const dto = link.active ? await api.trackingLinks.deactivate(link.id) : await api.trackingLinks.activate(link.id);
      toast(dto.active ? "Link activated" : "Link deactivated: it keeps its metrics but stops tracking new sales", "info");
      res.reload();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };
  // DELETE /tracking-links/:id (only links that never had a sale)
  const remove = async () => {
    setBusy("delete");
    try {
      await api.trackingLinks.remove(link.id);
      toast("Tracking link deleted", "info");
      router.push(back);
    } catch (e) {
      setBusy(null);
      setConfirm(false);
      toast(isApiError(e, "TRACKING_LINK_HAS_SALES") ? "This link has sales, so it can't be deleted. Deactivate it instead." : errorMessage(e), "error");
      res.reload();
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4 rounded-[28px] bg-surface-2 px-5 py-5">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
          <SourceIcon source={link.source} size={26} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span className="truncate text-[22px] font-semibold text-text">{link.name}</span>
          </span>
          <span className="text-sm text-dim">{perf.label || link.source}</span>
          {link.url && <span className="truncate text-sm text-muted">{link.url}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {link.publishable && link.url && (
            <Button
              size="sm"
              onClick={async () => {
                const ok = await copyText(link.url);
                toast(ok ? "Link copied" : "Could not copy link", ok ? "success" : "error");
              }}
            >
              Copy Link
            </Button>
          )}
          <Button size="sm" variant={link.active ? "ghost" : "white"} loading={busy === "toggle"} onClick={toggle}>
            {link.active ? "Deactivate" : "Activate"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MiniStat label="Clicks" value={compact(stats.clicks)} />
        <MiniStat label="Sales" value={stats.orders} />
        <MiniStat label="Revenue" value={money(fromCents(stats.netSales))} />
        <MiniStat label="Conversion" value={conversion(stats.orders, stats.clicks)} />
      </div>

      <ChoicePills
        value={range}
        onChange={setRange}
        options={[
          { value: "7", label: "7D" },
          { value: "30", label: "30D" },
          { value: "90", label: "90D" },
          { value: "all", label: "All Time" },
        ]}
      />

      <div className="flex flex-col gap-4 rounded-[28px] bg-surface-2 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[18px] font-semibold text-text">Clicks</h2>
          <span className="text-xs text-dim">{perf.periodLabel}</span>
        </div>
        {res.loading ? (
          <LoadState loading />
        ) : chart.total === 0 ? (
          <p className="py-10 text-center text-sm text-dim">No clicks in this period yet.</p>
        ) : (
          <LineChart values={chart.values} labels={chart.labels} highlightLabel={`${Math.max(...chart.values)}: clicks at peak`} />
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1 rounded-[24px] bg-surface-2 px-5 py-4">
          <span className="text-xs text-dim">Created</span>
          <span className="text-sm text-text">{date(link.createdAt)}</span>
        </div>
        <div className="flex flex-col gap-1 rounded-[24px] bg-surface-2 px-5 py-4">
          <span className="text-xs text-dim">Status</span>
          <span className="text-sm text-text">{link.active ? "Active" : `Deactivated ${date(perf.deactivatedAt)}`.trim()}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded-[24px] bg-[#2a1616] px-5 py-4">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] font-semibold text-danger">Delete Tracking Link</span>
          <span className="text-xs text-danger/80">
            {link.deletable ? "You can only delete this link if it has not generated any sales." : "This link has sales, so it can't be deleted. Deactivate it instead."}
          </span>
        </span>
        <Button variant="danger" size="sm" icon={<IconTrash size={15} />} disabled={!link.deletable} onClick={() => setConfirm(true)}>
          Delete
        </Button>
      </div>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Delete this link?">
        <p className="text-sm text-muted">{link.name} will stop tracking clicks. Anyone who opens it still reaches the event page.</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button variant="danger" icon={<IconTrash size={16} />} loading={busy === "delete"} onClick={remove}>
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
