"use client";

import { money } from "@/lib/data";
import { conversion, eventPromos, promoLabel, promoState, PROMO_STATE_LABEL } from "@/lib/marketing";
import { useNest } from "@/lib/store";
import type { EventItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { OpsPage, StatusPill } from "../../_lib/ops-ui";
import { MiniStat } from "../../_lib/marketing-ui";

const fmt = (d: string) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "No end date");

/** Figma "Promo Code Detail": status, Uses / Revenue / Discounts / Conversion, eligibility, schedule, usage. */
export function PromoDetail({ id, promoId }: { id: string; promoId: string }) {
  return <OpsPage id={id} width="md">{(event) => <Detail event={event} promoId={promoId} />}</OpsPage>;
}

function Detail({ event, promoId }: { event: EventItem; promoId: string }) {
  const toast = useToast();
  const updateEvent = useNest((s) => s.updateEvent);
  const list = eventPromos(event);
  const p = list.find((x) => x.id === promoId);
  const back = `/organizer/events/${event.id}/promo`;
  if (!p) return <EmptyState title="Promo code not found" action={<Button href={back}>Back to promo codes</Button>} />;

  const state = promoState(p);
  const eligible = p.appliesTo === "all" ? "All ticket types" : event.ticketTypes.filter((t) => p.ticketIds?.includes(t.id)).map((t) => t.name).join(" · ");
  const pct = Math.min(100, (p.uses / p.usageLimit) * 100);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="break-all font-mono text-[40px] font-extrabold tracking-wide text-text md:text-[52px]">{p.code}</h1>
        <div className="flex flex-wrap items-center gap-2 text-[15px] text-muted">
          {promoLabel(p)}
          <StatusPill label={PROMO_STATE_LABEL[state]} tone={state === "active" ? "success" : state === "paused" ? "primary" : "neutral"} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MiniStat label="Uses" value={p.uses} />
        <MiniStat label="Revenue" value={money(p.revenue ?? 0)} />
        <MiniStat label="Discounts" value={money(p.discounted ?? 0)} />
        <MiniStat label="Conversion" value={conversion(p.uses, p.views ?? 0)} />
      </div>

      <div className="flex flex-col gap-3">
        <InfoCard title="Eligible tickets" value={eligible || "—"} />
        <InfoCard title="Schedule" value={`${fmt(p.starts)} – ${fmt(p.expires)}`} />
        <div className="flex flex-col gap-3 rounded-[24px] bg-surface-2 px-5 py-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-text">Usage</span>
            <span className="text-muted">
              {p.uses} / {p.usageLimit} · {p.perUserLimit} per guest
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-3">
            <div className="h-full rounded-full bg-accent-gradient" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Button variant="white" size="lg" href={`${back}/new?edit=${p.id}`}>
          Edit promo
        </Button>
        <Button
          variant="outline"
          size="lg"
          onClick={() => {
            updateEvent(event.id, { promoCodes: list.map((x) => (x.id === p.id ? { ...x, paused: !x.paused } : x)) });
            toast(p.paused ? `${p.code} resumed` : `${p.code} paused`, "info");
          }}
        >
          {p.paused ? "Resume promo" : "Pause promo"}
        </Button>
      </div>
      <Button variant="ghost" size="lg" block href={back}>
        Back to promo codes
      </Button>
    </div>
  );
}

function InfoCard({ title, value }: { title: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[24px] bg-surface-2 px-5 py-4">
      <span className="text-sm font-semibold text-text">{title}</span>
      <span className="text-sm text-muted">{value}</span>
    </div>
  );
}
