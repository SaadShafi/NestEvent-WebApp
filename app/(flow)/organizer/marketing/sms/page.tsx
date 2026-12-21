"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage, fromCents } from "@/lib/api";
import type { SmsBlastDto, SmsUsageDto } from "@/lib/api/types";
import { compact, money } from "@/lib/data";
import { useActiveOrg } from "@/lib/wallet-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { IconMail, IconPlus, IconSearch } from "@/components/ui/icons";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { UnderlineTabs } from "../../events/[id]/_lib/ops-ui";
import { MarketingPage, shortDate, StatGrid, STATUS_TABS, type CampaignView } from "../_shared";

const STATUS_LABEL: Record<SmsBlastDto["status"], string> = {
  pending_review: "In review",
  queued: "Queued",
  sending: "Sending",
  completed: "Sent",
  failed: "Failed",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

/** Figma "SMS Blast": Sent / Delivered / Failed / Pending, Pending / Active / Completed / Rejected tabs, search, Create SMS Blast. */
export default function SmsBlastPage() {
  const { hydrated, orgId } = useActiveOrg();
  return (
    <MarketingPage title="SMS Blast" sub="Message your past and upcoming attendees.">
      {!hydrated ? (
        <Spinner />
      ) : !orgId ? (
        <EmptyState title="No organization yet" sub="Create an organization to message your attendees." action={<Button href="/organizer/organization/new">Create Organization</Button>} />
      ) : (
        <SmsBlasts orgId={orgId} />
      )}
    </MarketingPage>
  );
}

function SmsBlasts({ orgId }: { orgId: string }) {
  const toast = useToast();
  const [blasts, setBlasts] = useState<SmsBlastDto[] | null>(null);
  const [usage, setUsage] = useState<SmsUsageDto | null>(null);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<CampaignView>("active");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api.sms
      .list(orgId, { limit: 100 })
      .then((r) => setBlasts(r.data))
      .catch((e) => {
        setBlasts([]);
        toast(errorMessage(e), "error");
      });
    api.sms.usage(orgId).then(setUsage).catch(() => setUsage(null));
  }, [orgId, toast]);

  useEffect(() => {
    load();
    api.events
      .ofOrganization(orgId, { tab: "all", limit: 100 })
      .then((r) => setTitles(Object.fromEntries(r.data.map((e) => [e.id, e.title]))))
      .catch(() => {});
  }, [orgId, load]);

  const act = async (b: SmsBlastDto, kind: "send" | "cancel") => {
    setBusy(`${kind}-${b.id}`);
    try {
      const next = kind === "send" ? await api.sms.send(b.id) : await api.sms.cancel(b.id);
      setBlasts((list) => list?.map((x) => (x.id === b.id ? next : x)) ?? list);
      toast(kind === "send" ? "SMS blast is sending" : "SMS blast cancelled", "success");
      if (kind === "send") load();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(null);
    }
  };

  if (!blasts) return <Spinner />;

  const counted = blasts.filter((b) => b.view !== "rejected");
  const sum = (k: "sent" | "delivered" | "failed" | "pending") => counted.reduce((n, b) => n + (b.counts?.[k] ?? 0), 0);
  const shown = blasts.filter((b) => b.view === tab && (!q.trim() || (b.text ?? b.message ?? "").toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <>
      <StatGrid
        items={[
          { label: "Sent", value: compact(sum("sent")) },
          { label: "Delivered", value: compact(sum("delivered")) },
          { label: "Failed", value: compact(sum("failed")) },
          { label: "Pending", value: compact(sum("pending")) },
        ]}
      />
      {usage && (
        <p className="-mt-3 text-xs text-dim">
          {usage.senderBlocked ? (
            <span className="text-danger">SMS sending is blocked for this organization{usage.senderBlockedReason ? `: ${usage.senderBlockedReason}` : ""}. </span>
          ) : null}
          Today {usage.segmentsUsedToday.toLocaleString("en-US")}/{usage.dailySegmentCap.toLocaleString("en-US")} SMS segments · {money(fromCents(usage.segmentCost))} per segment ·
          Marketing balance {money(fromCents(usage.marketingBalance))} ·{" "}
          <Link href="/organizer/wallet/select-card" className="text-accent hover:underline">
            Top up
          </Link>
        </p>
      )}
      <UnderlineTabs tabs={STATUS_TABS} value={tab} onChange={setTab} />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search messages" left={<IconSearch size={18} />} aria-label="Search messages" />
      {shown.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No {tab} SMS blasts{q ? " match your search" : ""}.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((b) => {
            const canCancel = b.status === "pending_review" || b.status === "queued";
            return (
              <li key={b.id} className="flex gap-4 rounded-[24px] bg-surface-2 px-5 py-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
                  <IconMail size={22} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-xs text-dim">
                    {STATUS_LABEL[b.status]} {shortDate(b.createdAt)} · {b.recipientCount.toLocaleString("en-US")} recipients ·{" "}
                    {b.scope === "event" && b.eventId ? (titles[b.eventId] ?? "One event") : "All events"}
                  </span>
                  <span className="line-clamp-2 text-[16px] font-semibold text-text">{b.text ?? b.message}</span>
                  <span className="text-sm text-muted">
                    {b.actualSegments || b.estimatedSegments} SMS · {money(fromCents(b.actualCost || b.estimatedCost))}
                    {b.counts && b.status !== "pending_review" ? ` · ${b.counts.delivered} delivered · ${b.counts.failed} failed` : ""}
                  </span>
                  {b.status === "pending_review" && b.reviewDetails?.length > 0 && <span className="text-xs text-dim">In review: {b.reviewDetails.join(" · ")}</span>}
                  {(b.status === "rejected" || b.status === "failed") && (b.reviewNote || b.lastError) && (
                    <span className="text-xs text-danger">
                      {b.status === "rejected" ? "Rejected" : "Failed"}: {b.reviewNote || b.lastError}
                    </span>
                  )}
                  {(b.editable || b.sendable || canCancel) && (
                    <div className="mt-1 flex flex-wrap gap-4 text-xs font-medium">
                      {b.sendable && (
                        <button type="button" disabled={!!busy} onClick={() => act(b, "send")} className="text-accent hover:underline disabled:opacity-50">
                          {busy === `send-${b.id}` ? "Sending…" : "Send now"}
                        </button>
                      )}
                      {b.editable && (
                        <Link href={`/organizer/marketing/sms/new?edit=${b.id}`} className="text-text hover:text-accent">
                          Edit
                        </Link>
                      )}
                      {canCancel && (
                        <button type="button" disabled={!!busy} onClick={() => act(b, "cancel")} className="text-danger hover:underline disabled:opacity-50">
                          {busy === `cancel-${b.id}` ? "Cancelling…" : "Cancel"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Button size="lg" block href="/organizer/marketing/sms/new" icon={<IconPlus size={18} />}>
        Create SMS Blast
      </Button>
    </>
  );
}
