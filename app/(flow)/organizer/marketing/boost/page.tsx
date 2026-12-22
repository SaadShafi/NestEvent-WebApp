"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage, fromCents, isApiError } from "@/lib/api";
import type { BoostDto, BoostSummaryDto, EventDto } from "@/lib/api/types";
import { compact, money } from "@/lib/data";
import { useActiveOrg } from "@/lib/wallet-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconPlus, IconSearch } from "@/components/ui/icons";
import { EmptyState, Modal, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { UnderlineTabs } from "../../events/[id]/_lib/ops-ui";
import { MarketingPage, shortDate, StatGrid, STATUS_TABS, type CampaignView } from "../_shared";

const BOOST_VIEW: Record<BoostDto["status"], CampaignView> = {
  pending_payment: "pending",
  pending_review: "pending",
  scheduled: "active",
  active: "active",
  completed: "completed",
  stopped: "completed",
  rejected: "rejected",
  failed: "rejected",
  cancelled: "rejected",
};

const STATUS_LABEL: Record<BoostDto["status"], string> = {
  pending_payment: "Waiting for payment",
  pending_review: "In review",
  scheduled: "Scheduled",
  active: "Live",
  completed: "Completed",
  stopped: "Stopped",
  rejected: "Rejected",
  failed: "Payment failed",
  cancelled: "Cancelled",
};

const CANCELLABLE = new Set<BoostDto["status"]>(["pending_payment", "pending_review", "scheduled"]);

/** Figma "Boost Event": stats, Pending / Active / Completed / Rejected, search, boosted event cards → Create Boost Event. */
export default function BoostEventsPage() {
  const { hydrated, orgId } = useActiveOrg();
  return (
    <MarketingPage title="Boost Event" sub="Pay for priority placement in Explore and search.">
      {!hydrated ? (
        <Spinner />
      ) : !orgId ? (
        <EmptyState title="No organization yet" sub="Create an organization to boost its events." action={<Button href="/organizer/organization/new">Create Organization</Button>} />
      ) : (
        <Boosts orgId={orgId} />
      )}
    </MarketingPage>
  );
}

function Boosts({ orgId }: { orgId: string }) {
  const toast = useToast();
  const [boosts, setBoosts] = useState<BoostDto[] | null>(null);
  const [events, setEvents] = useState<Record<string, EventDto>>({});
  const [tab, setTab] = useState<CampaignView>("active");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [summary, setSummary] = useState<BoostSummaryDto | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(() => {
    api.boosts
      .list(orgId, { limit: 100 })
      .then((r) => setBoosts(r.data))
      .catch((e) => {
        setBoosts([]);
        toast(errorMessage(e), "error");
      });
    // GET /organizations/:orgId/boosts/summary: counts, spend and summed reach of every boost that ran
    api.boosts
      .summary(orgId)
      .then(setSummary)
      .catch(() => setSummary(null));
  }, [orgId, toast]);

  useEffect(() => {
    load();
    api.events
      .ofOrganization(orgId, { tab: "all", limit: 100 })
      .then((r) => setEvents(Object.fromEntries(r.data.map((e) => [e.id, e]))))
      .catch(() => {});
  }, [orgId, load]);

  const cancel = async (b: BoostDto) => {
    setBusy(b.id);
    try {
      const next = await api.boosts.cancel(b.id);
      setBoosts((list) => list?.map((x) => (x.id === b.id ? next : x)) ?? list);
      api.boosts.summary(orgId).then(setSummary).catch(() => {});
      toast("Boost cancelled. The full amount goes back to where it was paid from.", "success");
    } catch (e) {
      toast(isApiError(e, "CANNOT_CANCEL") ? "Live or finished boosts can't be cancelled" : errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  if (!boosts) return <Spinner />;

  const titleOf = (id: string) => events[id]?.title ?? "Event";
  const counted = boosts.filter((b) => BOOST_VIEW[b.status] !== "rejected");
  // summed reach from the summary; falls back to the per-boost performance of the loaded rows
  const perf = summary?.performance ?? sumPerformance(boosts);
  const shown = boosts.filter((b) => BOOST_VIEW[b.status] === tab && (!q.trim() || titleOf(b.eventId).toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <>
      <StatGrid
        items={[
          { label: "Active Boosts", value: summary?.active ?? boosts.filter((b) => b.status === "active").length },
          { label: "Pending", value: summary?.pending ?? boosts.filter((b) => b.status === "pending_review" || b.status === "pending_payment" || b.status === "scheduled").length },
          { label: "Impressions", value: compact(perf.impressions) },
          { label: "Spend", value: money(fromCents(summary ? summary.spent : counted.reduce((n, b) => n + (b.settlement?.consumedAmount ?? b.amount), 0))) },
        ]}
      />
      <StatGrid
        items={[
          { label: "Clicks", value: compact(perf.clicks) },
          { label: "Orders", value: compact(perf.orders) },
          { label: "Revenue", value: money(fromCents(perf.revenue)) },
          { label: "Conversion", value: perf.clicks ? `${perf.conversion}%` : "—" },
        ]}
      />
      <UnderlineTabs tabs={STATUS_TABS} value={tab} onChange={setTab} />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events" left={<IconSearch size={18} />} aria-label="Search boosted events" />
      {shown.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No {tab} boosts{q ? " match your search" : ""}.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {shown.map((b) => {
            const ev = events[b.eventId];
            const start = b.startAt ?? b.requestedStartAt ?? b.createdAt;
            return (
              <li
                key={b.id}
                role="button"
                tabIndex={0}
                onClick={() => setOpenId(b.id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOpenId(b.id);
                  }
                }}
                className="flex cursor-pointer gap-4 rounded-[24px] bg-surface-2 p-3 pr-4 transition hover:bg-surface-3/40"
              >
                <span className="relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-[18px] bg-surface-3">
                  {ev?.cover && <Image src={ev.cover} alt="" fill sizes="92px" className="object-cover" unoptimized />}
                </span>
                <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                  <span className="truncate text-[16px] font-semibold text-text">{titleOf(b.eventId)}</span>
                  <span className="text-xs text-dim">
                    {b.durationDays} {b.durationDays === 1 ? "day" : "days"} · {money(fromCents(b.amount))} · {b.funding === "card" ? "Card" : "Marketing balance"} ·{" "}
                    {b.endAt ? `${shortDate(start)} – ${shortDate(b.endAt)}` : `from ${shortDate(start)}`}
                  </span>
                  <span className="text-sm text-muted">
                    {STATUS_LABEL[b.status]}
                    {b.reviewNote && (b.status === "rejected" || b.status === "stopped") ? ` · ${b.reviewNote}` : ""}
                    {b.settlement?.refundAmount ? ` · ${money(fromCents(b.settlement.refundAmount))} refunded` : ""}
                  </span>
                  {b.performance?.from && (
                    <span className="text-xs text-dim">
                      {compact(b.performance.impressions)} impressions · {compact(b.performance.clicks)} clicks · {b.performance.orders} orders
                    </span>
                  )}
                  {CANCELLABLE.has(b.status) && (
                    <button
                      type="button"
                      disabled={busy === b.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void cancel(b);
                      }}
                      className="self-start text-xs font-medium text-danger hover:underline disabled:opacity-50"
                    >
                      {busy === b.id ? "Cancelling…" : "Cancel boost"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Button size="lg" block href="/organizer/marketing/boost/new" icon={<IconPlus size={18} />}>
        Create Boost Event
      </Button>
      <BoostDetail id={openId} title={openId ? titleOf(boosts.find((b) => b.id === openId)?.eventId ?? "") : ""} onClose={() => setOpenId(null)} />
    </>
  );
}

const ZERO_PERF = { impressions: 0, clicks: 0, orders: 0, tickets: 0, revenue: 0, conversion: 0 };

function sumPerformance(list: BoostDto[]) {
  const sum = list.reduce(
    (a, b) => {
      const p = b.performance;
      return p
        ? { ...a, impressions: a.impressions + p.impressions, clicks: a.clicks + p.clicks, orders: a.orders + p.orders, tickets: a.tickets + p.tickets, revenue: a.revenue + p.revenue }
        : a;
    },
    { ...ZERO_PERF },
  );
  return { ...sum, conversion: sum.clicks ? Math.round((sum.orders / sum.clicks) * 1000) / 10 : 0 };
}

/** Boost detail (GET /boosts/:id): status, schedule, settlement and performance during the window it ran. */
function BoostDetail({ id, title, onClose }: { id: string | null; title: string; onClose: () => void }) {
  const [state, setState] = useState<{ id: string; boost?: BoostDto; error?: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    api.boosts
      .get(id)
      .then((boost) => alive && setState({ id, boost }))
      .catch((e) => alive && setState({ id, error: errorMessage(e) }));
    return () => {
      alive = false;
    };
  }, [id]);

  const cur = state && state.id === id ? state : null;
  const b = cur?.boost;
  const p = b?.performance;
  const rows: [string, string][] = b
    ? [
        ["Status", STATUS_LABEL[b.status]],
        ["Duration", `${b.durationDays} ${b.durationDays === 1 ? "day" : "days"}`],
        ["Price", money(fromCents(b.amount))],
        ["Paid with", b.funding === "card" ? "Card" : "Marketing balance"],
        ["Runs", b.startAt ? `${shortDate(b.startAt)}${b.endAt ? ` – ${shortDate(b.endAt)}` : ""}` : b.requestedStartAt ? `Requested from ${shortDate(b.requestedStartAt)}` : "Starts once approved"],
        ...(b.settlement
          ? ([
              ["Charged", money(fromCents(b.settlement.consumedAmount))],
              ["Refunded", `${money(fromCents(b.settlement.refundAmount))}${b.settlement.unusedDays ? ` · ${b.settlement.unusedDays} unused ${b.settlement.unusedDays === 1 ? "day" : "days"}` : ""}`],
            ] as [string, string][])
          : []),
        ...(b.reviewNote ? ([["Note", b.reviewNote]] as [string, string][]) : []),
      ]
    : [];

  return (
    <Modal open={!!id} onClose={onClose} title={title || "Boost"}>
      {!cur ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : !b ? (
        <p className="text-sm text-danger">{cur.error}</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: "Impressions", value: compact(p?.impressions ?? 0) },
              { label: "Clicks", value: compact(p?.clicks ?? 0) },
              { label: "Orders", value: `${p?.orders ?? 0}${p?.tickets ? ` · ${p.tickets} tickets` : ""}` },
              { label: "Revenue", value: money(fromCents(p?.revenue ?? 0)) },
            ].map((it) => (
              <div key={it.label} className="flex flex-col gap-1 rounded-[20px] bg-surface px-4 py-3">
                <span className="text-xs text-muted">{it.label}</span>
                <span className="truncate text-[18px] font-semibold text-text">{it.value}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-dim">
            {p?.from ? `Measured ${shortDate(p.from)}${p.to ? ` – ${shortDate(p.to)}` : ""} · conversion ${p.clicks ? `${p.conversion}%` : "—"}` : "Performance shows up once the boost starts running."}
          </p>
          <dl className="flex flex-col gap-2 rounded-[20px] bg-surface px-4 py-3 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right text-text">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Modal>
  );
}
