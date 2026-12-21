"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage, fromCents, isApiError } from "@/lib/api";
import type { BoostDto, EventDto } from "@/lib/api/types";
import { money } from "@/lib/data";
import { useActiveOrg } from "@/lib/wallet-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconPlus, IconSearch } from "@/components/ui/icons";
import { EmptyState, Spinner } from "@/components/ui/primitives";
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

  const load = useCallback(() => {
    api.boosts
      .list(orgId, { limit: 100 })
      .then((r) => setBoosts(r.data))
      .catch((e) => {
        setBoosts([]);
        toast(errorMessage(e), "error");
      });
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
  const shown = boosts.filter((b) => BOOST_VIEW[b.status] === tab && (!q.trim() || titleOf(b.eventId).toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <>
      <StatGrid
        items={[
          { label: "Active Boosts", value: boosts.filter((b) => b.status === "active").length },
          { label: "In Review", value: boosts.filter((b) => b.status === "pending_review").length },
          { label: "Scheduled", value: boosts.filter((b) => b.status === "scheduled").length },
          { label: "Spend", value: money(fromCents(counted.reduce((n, b) => n + (b.settlement?.consumedAmount ?? b.amount), 0))) },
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
              <li key={b.id} className="flex gap-4 rounded-[24px] bg-surface-2 p-3 pr-4">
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
                  {CANCELLABLE.has(b.status) && (
                    <button
                      type="button"
                      disabled={busy === b.id}
                      onClick={() => cancel(b)}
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
    </>
  );
}
