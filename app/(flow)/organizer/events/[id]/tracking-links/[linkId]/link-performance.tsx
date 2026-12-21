"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { compact, money } from "@/lib/data";
import { conversion, eventLinks } from "@/lib/marketing";
import { useNest } from "@/lib/store";
import type { EventItem, TrackingLink } from "@/lib/types";
import { copyText, hashString } from "@/lib/utils";
import { LineChart } from "@/app/(app)/dashboard/_components/charts";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { IconEdit, IconTrash } from "@/components/ui/icons";
import { EmptyState, Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { OpsPage } from "../../_lib/ops-ui";
import { MiniStat, SourceIcon } from "../../_lib/marketing-ui";
import { ChoicePills } from "../../../new/_lib/wizard-ui";

type Range = "7" | "30" | "90" | "all";

/** Spread a total over `n` buckets with a stable, link-specific shape. */
function series(link: TrackingLink, total: number, n: number, salt: string) {
  const weights = Array.from({ length: n }, (_, i) => 1 + (hashString(`${link.id}-${salt}-${i}`) % 9));
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => Math.round((w / sum) * total));
}

function chartFor(link: TrackingLink, range: Range) {
  const now = new Date();
  if (range === "7") {
    const labels = Array.from({ length: 7 }, (_, i) => new Date(now.getTime() - (6 - i) * 864e5).toLocaleDateString("en-US", { weekday: "short" }));
    return { labels, share: 0.12 };
  }
  if (range === "30") return { labels: ["Wk 1", "Wk 2", "Wk 3", "Wk 4", "Wk 5"], share: 0.4 };
  const months = range === "90" ? 3 : 6;
  const labels = Array.from({ length: months }, (_, i) =>
    new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1).toLocaleDateString("en-US", { month: "short" }),
  );
  return { labels, share: range === "90" ? 0.75 : 1 };
}

/** Figma "Link Performance": header + Copy Link, Clicks / Sales / Revenue / Conversion, range pills, Clicks & Sales chart, delete. */
export function LinkPerformance({ id, linkId }: { id: string; linkId: string }) {
  return <OpsPage id={id} width="lg">{(event) => <Performance event={event} linkId={linkId} />}</OpsPage>;
}

function Performance({ event, linkId }: { event: EventItem; linkId: string }) {
  const router = useRouter();
  const toast = useToast();
  const updateEvent = useNest((s) => s.updateEvent);
  const list = eventLinks(event);
  const link = list.find((l) => l.id === linkId);
  const [range, setRange] = useState<Range>("all");
  const [metric, setMetric] = useState<"clicks" | "sales">("clicks");
  const [rename, setRename] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const back = `/organizer/events/${event.id}/tracking-links`;

  const chart = useMemo(() => {
    if (!link) return null;
    const { labels, share } = chartFor(link, range);
    const total = Math.round((metric === "clicks" ? link.clicks : link.sales) * share);
    return { labels, values: series(link, total, labels.length, `${range}-${metric}`), total };
  }, [link, range, metric]);

  if (!link || !chart) return <EmptyState title="Tracking link not found" action={<Button href={back}>All tracking links</Button>} />;

  const scale = chartFor(link, range).share;
  const clicks = Math.round(link.clicks * scale);
  const sales = Math.round(link.sales * scale);
  const revenue = Math.round(link.revenue * scale);
  const save = (patch: Partial<TrackingLink>) => updateEvent(event.id, { trackingLinks: list.map((l) => (l.id === link.id ? { ...l, ...patch } : l)) });
  const date = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "No activity yet");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4 rounded-[28px] bg-surface-2 px-5 py-5">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
          <SourceIcon source={link.source} size={26} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span className="truncate text-[22px] font-semibold text-text">{link.name}</span>
            <button type="button" onClick={() => setRename(link.name)} className="grid h-8 w-8 place-items-center rounded-full bg-surface-3 text-text hover:bg-surface" aria-label="Rename link">
              <IconEdit size={14} />
            </button>
          </span>
          <span className="text-sm text-dim">{link.source}</span>
          <span className="truncate text-sm text-muted">{link.url}</span>
        </div>
        <Button
          size="sm"
          onClick={async () => {
            const ok = await copyText(link.url);
            toast(ok ? "Link copied" : "Could not copy link", ok ? "success" : "error");
          }}
        >
          Copy Link
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MiniStat label="Clicks" value={compact(clicks)} />
        <MiniStat label="Sales" value={sales} />
        <MiniStat label="Revenue" value={money(revenue)} />
        <MiniStat label="Conversion" value={conversion(sales, clicks)} />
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
          <h2 className="text-[18px] font-semibold text-text">Clicks &amp; Sales</h2>
          <div className="w-[220px]">
            <ChoicePills
              value={metric}
              onChange={setMetric}
              options={[
                { value: "clicks", label: "Clicks" },
                { value: "sales", label: "Sales" },
              ]}
            />
          </div>
        </div>
        {chart.total === 0 ? (
          <p className="py-10 text-center text-sm text-dim">No {metric} in this period yet.</p>
        ) : (
          <LineChart values={chart.values} labels={chart.labels} highlightLabel={`${Math.max(...chart.values)}: ${metric} at peak`} />
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1 rounded-[24px] bg-surface-2 px-5 py-4">
          <span className="text-xs text-dim">Created</span>
          <span className="text-sm text-text">{date(link.createdAt)}</span>
        </div>
        <div className="flex flex-col gap-1 rounded-[24px] bg-surface-2 px-5 py-4">
          <span className="text-xs text-dim">Last Activity</span>
          <span className="text-sm text-text">{date(link.lastActivity)}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded-[24px] bg-[#2a1616] px-5 py-4">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] font-semibold text-danger">Delete Tracking Link</span>
          <span className="text-xs text-danger/80">You can only delete this link if it has not generated any sales.</span>
        </span>
        <Button variant="danger" size="sm" icon={<IconTrash size={15} />} disabled={link.sales > 0} onClick={() => setConfirm(true)}>
          Delete
        </Button>
      </div>

      <Modal open={rename !== null} onClose={() => setRename(null)} title="Rename Link">
        <Field label="Link Name">
          <Input value={rename ?? ""} onChange={(e) => setRename(e.target.value)} maxLength={40} />
        </Field>
        <Button
          className="mt-5"
          block
          disabled={!rename?.trim()}
          onClick={() => {
            save({ name: rename!.trim() });
            setRename(null);
            toast("Link renamed", "success");
          }}
        >
          Save
        </Button>
      </Modal>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Delete this link?">
        <p className="text-sm text-muted">{link.name} will stop tracking clicks. Anyone who opens it still reaches the event page.</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            icon={<IconTrash size={16} />}
            onClick={() => {
              updateEvent(event.id, { trackingLinks: list.filter((l) => l.id !== link.id) });
              toast("Tracking link deleted", "info");
              router.push(back);
            }}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
