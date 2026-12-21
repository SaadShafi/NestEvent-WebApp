"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { eventFromApi } from "@/lib/api/mappers";
import { money } from "@/lib/data";
import { useNest } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FlowPage } from "@/components/shell/flow-layout";
import { Modal, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconCalendar, IconCheckCircle, IconClock } from "@/components/ui/icons";
import { CHART_COLORS, DonutChart, LineChart, type DonutSlice } from "@/app/(app)/dashboard/_components/charts";
import { IconWallet } from "@/app/(app)/dashboard/_components/dashboard-icons";
import {
  conversionRate,
  downloadText,
  eventStats,
  isoDay,
  parseAnalytics,
  type AnalyticsData,
  type SeriesPoint,
} from "@/app/(app)/dashboard/_components/org-stats";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const RANGES = [
  { key: "30", label: "Last 30 days", days: 30 },
  { key: "7", label: "Last 7 days", days: 7 },
  { key: "90", label: "Last 90 days", days: 90 },
];

const SLICE_COLORS = [CHART_COLORS.accentLight, CHART_COLORS.blue, CHART_COLORS.lime, "#b9b9b9"];

const num = (n: number) => n.toLocaleString("en-US");

/** "May 01 - May 30" */
function monthRange(start: Date, end: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${MONTHS[start.getMonth()]} ${pad(start.getDate())} - ${MONTHS[end.getMonth()]} ${pad(end.getDate())}`;
}

/** "2026-05-04" → "May 04"; other labels pass through. */
function shortLabel(label: string) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(label);
  if (!m) return label;
  return m[3] ? `${MONTHS[Number(m[2]) - 1]} ${m[3]}` : MONTHS[Number(m[2]) - 1];
}

/** Four evenly spaced axis labels (first … last) like the Figma chart. */
function axisLabels(series: SeriesPoint[]) {
  if (series.length <= 4) return series.map((p) => shortLabel(p.label));
  return [0, 1, 2, 3].map((i) => shortLabel(series[Math.round((i * (series.length - 1)) / 3)].label));
}

function KpiTile({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return (
    <div className="flex min-w-0 flex-col rounded-[24px] border border-white/5 bg-[#121212] p-3 sm:p-4 lg:h-[140px]">
      <span className="grid h-9 w-9 place-items-center rounded-full bg-[#1f1f1f] text-accent">{icon}</span>
      <span className="mt-3 truncate text-[18px] font-bold text-text sm:mt-4 sm:text-[26px]">{value}</span>
      <span className="mt-0.5 truncate text-[11px] text-text/90 sm:text-[15px]">{label}</span>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-4 py-2.5">
      <span className="min-w-0 flex-1 text-[14px] text-dim sm:text-[16px]">{label}</span>
      <span className="shrink-0 text-[14px] text-text sm:text-[16px]">{value}</span>
    </div>
  );
}

/** Full analytics for one event: KPIs, sales line chart, ticket-type donut and summary (GET /events/:id/analytics). */
export function EventAnalytics({ id }: { id: string }) {
  const toast = useToast();
  const hydrated = useNest((s) => s.hydrated);
  const event = useNest((s) => s.events.find((e) => e.id === id));
  const [rangeKey, setRangeKey] = useState("30");
  const [rangeOpen, setRangeOpen] = useState(false);
  const [data, setData] = useState<{ key: string; value: AnalyticsData | null } | null>(null);
  const [missing, setMissing] = useState(false);
  const [exporting, setExporting] = useState(false);

  const range = RANGES.find((r) => r.key === rangeKey) ?? RANGES[0];
  const rangeLabel = useMemo(() => {
    const end = new Date();
    const start = new Date(end);
    start.setDate(end.getDate() - range.days);
    return monthRange(start, end);
  }, [range.days]);

  // the event itself (title, ticket types) when the store doesn't have it yet
  useEffect(() => {
    let alive = true;
    api.events
      .get(id)
      .then((dto) => useNest.getState().upsertEvents([eventFromApi(dto)]))
      .catch(() => alive && setMissing(true));
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    let alive = true;
    api.events
      .analytics(id, { from: isoDay(range.days), to: isoDay(0), granularity: "day" })
      .then((raw) => alive && setData({ key: rangeKey, value: parseAnalytics(raw) }))
      .catch((e) => {
        if (!alive) return;
        setData({ key: rangeKey, value: null });
        toast(errorMessage(e, "Could not load analytics"), "error");
      });
    return () => {
      alive = false;
    };
  }, [id, rangeKey, range.days, toast]);

  const backHref = `/organizer/events/${id}`;

  if (!hydrated || (!event && !missing)) {
    return (
      <FlowPage title="Back" backHref={backHref} width="xl">
        <Spinner />
      </FlowPage>
    );
  }
  if (!event) {
    return (
      <FlowPage title="Back" backHref="/organizer/events" width="xl">
        <div className="flex flex-col items-start gap-4">
          <p className="text-lg text-text">This event no longer exists.</p>
          <Button variant="white" href="/organizer/events">
            Back to My Events
          </Button>
        </div>
      </FlowPage>
    );
  }

  const loading = !data || data.key !== rangeKey;
  const a = loading ? null : data.value;
  // real numbers only: the analytics response, else what the event's ticket types report
  const fallback = eventStats(event);
  const stats = {
    revenue: a?.revenue ?? fallback.revenue,
    sold: a?.sold ?? fallback.sold,
    visits: a?.views ?? 0,
    byType: a?.byType.length ? a.byType : fallback.byType,
  };
  const conversion = a?.conversion != null ? `${a.conversion.toFixed(1)}%` : conversionRate(stats.sold, stats.visits);

  const points = a?.series ?? [];
  const series = points.length ? points.map((p) => p.revenue) : [0, 0];
  const labels = points.length ? axisLabels(points) : [];
  const lowIndex = series.reduce((best, v, i) => (v < series[best] ? i : best), 0);
  const lowLabel = points[lowIndex] ? `${money(series[lowIndex])}: Low sales on ${shortLabel(points[lowIndex].label)}` : undefined;
  // second half of the range vs the first half
  const half = Math.floor(series.length / 2);
  const before = series.slice(0, half).reduce((n, v) => n + v, 0);
  const after = series.slice(half).reduce((n, v) => n + v, 0);
  const growth = before > 0 ? Math.round(((after - before) / before) * 100) : 0;

  const exportCsv = async () => {
    setExporting(true);
    try {
      const csv = await api.organizations.analyticsCsv(event.organizationId, { eventId: id, from: isoDay(range.days), to: isoDay(0), granularity: "day" });
      downloadText(csv, `${event.slug || event.id}-analytics.csv`);
    } catch (e) {
      toast(errorMessage(e, "Could not export analytics"), "error");
    } finally {
      setExporting(false);
    }
  };

  // Top 3 ticket types by revenue (by tickets for free events), the rest grouped as "Other".
  const byRevenue = stats.revenue > 0;
  const top = stats.byType.slice(0, 3);
  const rest = stats.byType.slice(3);
  const slices: DonutSlice[] = [
    ...top.map((t, i) => ({
      label: t.name,
      value: byRevenue ? t.revenue : t.sold,
      color: SLICE_COLORS[i],
      amountLabel: byRevenue ? money(t.revenue) : `${num(t.sold)} tickets`,
    })),
    ...(rest.length
      ? [
          {
            label: "Other",
            value: rest.reduce((n, t) => n + (byRevenue ? t.revenue : t.sold), 0),
            color: SLICE_COLORS[3],
            amountLabel: byRevenue ? money(rest.reduce((n, t) => n + t.revenue, 0)) : `${num(rest.reduce((n, t) => n + t.sold, 0))} tickets`,
          },
        ]
      : []),
  ];

  return (
    <FlowPage title="View Analytics" backHref={backHref} width="full" stacked>
      <div className="flex flex-col gap-7">
        {/* Figma row 1: KPI tiles + date range */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-9">
          <div className="grid grid-cols-3 gap-2.5 sm:gap-5 lg:grid-cols-[repeat(3,156px)]">
            <KpiTile icon={<IconWallet size={20} />} value={money(stats.revenue).replace(/\.00$/, "")} label="Revenue" />
            <KpiTile icon={<IconClock size={20} />} value={num(stats.sold)} label="Tickets" />
            <KpiTile icon={<IconCalendar size={20} />} value={num(stats.visits)} label="Page Visits" />
          </div>
          <button
            type="button"
            onClick={() => setRangeOpen(true)}
            className="flex h-14 w-full items-center justify-between gap-3 rounded-full bg-surface px-6 text-left text-[15px] text-text transition hover:bg-surface-3 lg:h-[66px] lg:w-[458px] lg:text-[17px]"
            aria-label={`Date range: ${range.label}`}
          >
            <span className="truncate">{rangeLabel}</span>
            <IconCalendar size={22} className="shrink-0" />
          </button>
          <Button variant="white" onClick={() => void exportCsv()} loading={exporting} className="lg:h-[66px]">
            Export CSV
          </Button>
          {loading && <Spinner className="h-6 w-6" />}
        </div>

        {/* Figma row 2: Sales Performance · Top Tickets Types · Summary */}
        <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
          <section className="flex min-w-0 flex-col rounded-[28px] border border-white/5 bg-[#121212] p-5 sm:p-7">
            <h2 className="text-[22px] font-semibold text-text sm:text-[26px]">Sales Performance</h2>
            <p className="mb-8 text-[15px] text-dim sm:text-[19px]">{rangeLabel}</p>
            <LineChart values={series} labels={labels} highlightIndex={points.length ? lowIndex : undefined} highlightLabel={lowLabel} />
            <div className="mt-10 flex items-center gap-4">
              <span className="text-[34px] font-medium text-text sm:text-[40px]">{Math.abs(growth)}%</span>
              <span className="text-[14px] leading-snug text-dim sm:text-[17px]">
                Your sales performance is {Math.abs(growth)}% {growth < 0 ? "lower" : "better"} compared to the start of this period
              </span>
            </div>
          </section>

          <section className="flex min-w-0 flex-col rounded-[28px] border border-white/5 bg-[#121212] p-5 sm:p-7">
            <h2 className="text-[22px] font-semibold text-text sm:text-[26px]">Top Tickets Types</h2>
            <p className="mb-4 text-[15px] text-dim sm:text-[19px]">{rangeLabel}</p>
            {slices.length ? <DonutChart slices={slices} stacked /> : <p className="text-sm text-dim">This event has no ticket types yet.</p>}
          </section>

          <section className="min-w-0 rounded-[28px] border border-white/5 bg-[#121212] p-5 sm:p-7 md:col-span-2 xl:col-span-1">
            <h2 className="mb-4 text-[22px] font-semibold text-text sm:text-[26px]">Summary</h2>
            <SummaryRow label="Total Revenue" value={money(stats.revenue)} />
            <SummaryRow label="Total Tickets Sold" value={num(stats.sold)} />
            <SummaryRow label="Total Page Visits" value={num(stats.visits)} />
            <SummaryRow label="Conversions Rate ( Tickets sold/ Visits )" value={conversion} />
          </section>
        </div>
      </div>

      <Modal open={rangeOpen} onClose={() => setRangeOpen(false)} title="Date range">
        <div className="flex flex-col gap-2">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => {
                setRangeKey(r.key);
                setRangeOpen(false);
              }}
              className={cn(
                "flex items-center gap-3 rounded-[16px] border-[1.5px] bg-surface px-4 py-4 text-left transition hover:bg-surface-3",
                r.key === rangeKey ? "border-accent" : "border-transparent",
              )}
            >
              <span className="flex-1 font-medium text-text">{r.label}</span>
              {r.key === rangeKey && <IconCheckCircle size={20} className="text-accent" />}
            </button>
          ))}
        </div>
        <Button variant="white" block className="mt-4" onClick={() => setRangeOpen(false)}>
          Done
        </Button>
      </Modal>
    </FlowPage>
  );
}
