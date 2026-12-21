"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { promoFromApi } from "@/lib/api/mappers";
import { money } from "@/lib/data";
import { conversion, promoLabel, PROMO_STATE_LABEL } from "@/lib/marketing";
import type { EventItem, PromoCode } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { IconTrash } from "@/components/ui/icons";
import { EmptyState, Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useLoad } from "../../_lib/event-ops";
import { LoadState, OpsPage, StatusPill } from "../../_lib/ops-ui";
import { MiniStat, promoStateOf } from "../../_lib/marketing-ui";

const fmt = (d: string, empty = "No end date") =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : empty;

/** Figma "Promo Code Detail": status, Uses / Revenue / Discounts / Conversion, eligibility, schedule, usage. */
export function PromoDetail({ id, promoId }: { id: string; promoId: string }) {
  return <OpsPage id={id} width="md">{(event) => <Detail event={event} promoId={promoId} />}</OpsPage>;
}

function Detail({ event, promoId }: { event: EventItem; promoId: string }) {
  const toast = useToast();
  const router = useRouter();
  // GET /promo-codes/:id — detail + performance
  const res = useLoad<PromoCode>(promoId, async () => promoFromApi(await api.promoCodes.get(promoId), event.timezone));
  const [busy, setBusy] = useState<"pause" | "delete" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const p = res.data;
  const back = `/organizer/events/${event.id}/promo`;
  if (!p) {
    if (res.loading) return <LoadState loading />;
    return <EmptyState title="Promo code not found" sub={res.error ? errorMessage(res.error) : undefined} action={<Button href={back}>Back to promo codes</Button>} />;
  }

  const state = promoStateOf(p);
  const eligible = p.appliesTo === "all" ? "All ticket types" : event.ticketTypes.filter((t) => p.ticketIds?.includes(t.id)).map((t) => t.name).join(" · ");
  const pct = p.usageLimit ? Math.min(100, (p.uses / p.usageLimit) * 100) : 0;

  // POST /promo-codes/:id/pause | resume
  const togglePause = async () => {
    setBusy("pause");
    try {
      const dto = p.paused ? await api.promoCodes.resume(p.id) : await api.promoCodes.pause(p.id);
      res.setData(() => promoFromApi(dto, event.timezone));
      toast(p.paused ? `${p.code} resumed` : `${p.code} paused`, "info");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };
  // DELETE /promo-codes/:id
  const remove = async () => {
    setBusy("delete");
    try {
      await api.promoCodes.remove(p.id);
      toast(`${p.code} deleted`, "info");
      router.push(back);
    } catch (e) {
      setBusy(null);
      toast(errorMessage(e), "error");
    }
  };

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
        <InfoCard title="Schedule" value={`${fmt(p.starts, "Now")} – ${fmt(p.expires)}`} />
        <div className="flex flex-col gap-3 rounded-[24px] bg-surface-2 px-5 py-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-text">Usage</span>
            <span className="text-muted">
              {p.uses} / {p.usageLimit || "∞"} · {p.perUserLimit ? `${p.perUserLimit} per guest` : "no per-guest limit"}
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
        <Button variant="outline" size="lg" loading={busy === "pause"} onClick={togglePause}>
          {p.paused ? "Resume promo" : "Pause promo"}
        </Button>
      </div>
      <Button variant="danger" size="lg" block icon={<IconTrash size={16} />} onClick={() => setConfirm(true)}>
        Delete promo
      </Button>
      <Button variant="ghost" size="lg" block href={back}>
        Back to promo codes
      </Button>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Delete this promo code?">
        <p className="text-sm text-muted">{p.code} will stop working at checkout. Orders that already used it keep their discount.</p>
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

function InfoCard({ title, value }: { title: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[24px] bg-surface-2 px-5 py-4">
      <span className="text-sm font-semibold text-text">{title}</span>
      <span className="text-sm text-muted">{value}</span>
    </div>
  );
}
