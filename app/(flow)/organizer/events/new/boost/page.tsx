"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, fromCents, isApiError } from "@/lib/api";
import { joinLocal } from "@/lib/api/mappers";
import { money } from "@/lib/data";
import { useNest } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { FlowPage } from "@/components/shell/flow-layout";
import { DisplayTitle } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconChevronDown, IconWallet } from "@/components/ui/icons";
import { useDraft, WIZARD } from "../_lib/use-draft";
import { publishDraft, wizardErrorMessage } from "../_lib/sync";

const STARTS = [
  { value: "now", label: "Immediately" },
  { value: "schedule", label: "Schedule" },
];
const dayLabel = (d: number) => `${d} ${d === 1 ? "Day" : "Days"}`;

export default function BoostPage() {
  const router = useRouter();
  const toast = useToast();
  const { draft, ready, setDraft } = useDraft();
  const activeOrgId = useNest((s) => s.activeOrgId);
  const orgId = draft?.organizationId ?? activeOrgId ?? "";
  const [durations, setDurations] = useState<number[]>([1, 3, 7]);
  const [days, setDays] = useState("3");
  const [quote, setQuote] = useState<{ amount: number; pricePerDay: number } | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [start, setStart] = useState("now");
  const [scheduleDate, setScheduleDate] = useState("");
  const [busy, setBusy] = useState<"boost" | "skip" | null>(null);

  // GET /boosts/packages → durations; GET /organizations/:id/wallet → marketing balance (owner only)
  useEffect(() => {
    let alive = true;
    api.boosts
      .packages()
      .then((p) => {
        if (!alive || !p.packages?.length) return;
        const list = p.packages.map((x) => x.days).sort((a, b) => a - b);
        setDurations(list);
        setDays((d) => (list.includes(Number(d)) ? d : String(list[0])));
      })
      .catch(() => {});
    if (orgId) {
      api.wallet
        .get(orgId)
        .then((w) => alive && setBalance(fromCents(w.marketing)))
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [orgId]);

  useEffect(() => {
    let alive = true;
    api.boosts
      .quote(Number(days))
      .then((q) => alive && setQuote({ amount: fromCents(q.amount), pricePerDay: fromCents(q.pricePerDay) }))
      .catch(() => alive && setQuote(null));
    return () => {
      alive = false;
    };
  }, [days]);

  const budget = quote?.amount ?? 0;
  const dailyRate = quote?.pricePerDay ?? budget / Number(days);
  const tax = 0;
  const total = budget;

  const publish = async (boosted: boolean) => {
    if (!draft) return;
    if (boosted) {
      if (!quote) return toast("Boost pricing is not available right now", "error");
      if (start === "schedule" && !scheduleDate) return toast("Pick a start date for the boost", "error");
    }
    setBusy(boosted ? "boost" : "skip");
    let ev;
    try {
      ev = await publishDraft();
    } catch (e) {
      setBusy(null);
      toast(wizardErrorMessage(e), "error");
      if (isApiError(e, "EVENT_INCOMPLETE") || isApiError(e, "INVALID_CATEGORY") || isApiError(e, "INVALID_TIMEZONE")) router.push(WIZARD.review);
      return;
    }
    const inReview = ev.status === "pending_review";
    let note = inReview ? "Event sent for review" : "Event published";
    if (boosted) {
      try {
        await api.boosts.create(ev.organizationId, {
          eventId: ev.id,
          durationDays: Number(days),
          funding: "wallet",
          startMode: start === "now" ? "immediately" : "scheduled",
          startAt: start === "schedule" ? joinLocal(scheduleDate, "09:00", ev.timezone) : undefined,
        });
        note += `. Boost for ${days} day${days === "1" ? "" : "s"} is waiting for approval`;
      } catch (e) {
        note += isApiError(e, "INSUFFICIENT_MARKETING_BALANCE")
          ? ". Top up your marketing balance to boost it"
          : `, but the boost failed: ${wizardErrorMessage(e)}`;
      }
    }
    setDraft(null);
    toast(note, boosted && !note.includes("waiting") ? "info" : "success");
    router.push(`${WIZARD.success}?id=${ev.id}&status=${ev.status}`);
  };

  return (
    <FlowPage title="Back" backHref={WIZARD.review} width="lg">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,380px)_minmax(0,420px)] lg:justify-between">
        <div className="flex flex-col gap-6">
          <DisplayTitle sub="Paid event boosting.">Boost Event</DisplayTitle>
          <Field label="Boost Duration">
            <Select value={days} onChange={(e) => setDays(e.target.value)} options={durations.map((d) => ({ value: String(d), label: dayLabel(d) }))} />
          </Field>
          <Field label="Budget">
            <Input type="number" min={0} value={budget} readOnly left={<span>$</span>} />
          </Field>
          <Field label="Start">
            <Select value={start} onChange={(e) => setStart(e.target.value)} options={STARTS} />
          </Field>
          {start === "schedule" && (
            <Field label="Start Date">
              <Input type="date" value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} className="[color-scheme:dark]" />
            </Field>
          )}
        </div>

        <div className="flex flex-col gap-4 rounded-[28px] bg-surface-2 p-5">
          <h3 className="text-[20px] font-semibold text-text">Order Summary</h3>
          <dl className="flex flex-col gap-2 text-[13px]">
            <div className="flex justify-between">
              <dt className="text-muted">Quantity</dt>
              <dd className="text-text">{days} day{days === "1" ? "" : "s"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Tax fee</dt>
              <dd className="text-text">{money(tax)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Ticket Price</dt>
              <dd className="text-text">
                {money(budget)} <span className="text-dim">({money(dailyRate)}/day)</span>
              </dd>
            </div>
            <div className="mt-1 flex justify-between text-[20px] font-semibold">
              <dt className="text-text">Total Payment</dt>
              <dd className="text-text">{money(total)}</dd>
            </div>
          </dl>

          <h4 className="mt-2 text-[17px] font-semibold text-text">Payment method</h4>
          <button
            type="button"
            onClick={() => toast("Boosts are paid from your organization's marketing balance", "info")}
            className="flex h-16 items-center gap-3 rounded-full bg-surface px-4 text-left transition hover:bg-surface-3"
          >
            <span className="grid h-10 w-10 place-items-center rounded-full bg-[#2a1a0c]">
              <IconWallet size={22} className="text-accent" />
            </span>
            <span className="flex flex-1 flex-col">
              <span className="text-[15px] font-medium text-text">Marketing balance</span>
              <span className="text-xs text-muted">{balance == null ? "Organization wallet" : `${money(balance)} available`}</span>
            </span>
            <IconChevronDown size={18} className="text-text" />
          </button>

          <div className="mt-2 grid grid-cols-2 gap-3">
            <Button variant="white" size="lg" onClick={() => void publish(true)} loading={busy === "boost"} disabled={!ready || busy === "skip"}>
              Boost payment
            </Button>
            <Button variant="primary" size="lg" onClick={() => void publish(false)} loading={busy === "skip"} disabled={!ready || busy === "boost"}>
              Skip boost
            </Button>
          </div>
        </div>
      </div>
    </FlowPage>
  );
}
