"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, errorMessage, fromCents, isApiError, newIdempotencyKey } from "@/lib/api";
import { paymentsPublishableKey } from "@/lib/api/stripe";
import type { BoostPackagesDto, BoostQuoteDto, EventDto } from "@/lib/api/types";
import { money } from "@/lib/data";
import { cn } from "@/lib/utils";
import { useActiveOrg } from "@/lib/wallet-store";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { IconMastercard } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { IconWallet } from "../../../wallet/_components/wallet-ui";
import { StripePayModal } from "../../../wallet/_components/stripe-pay";
import { MarketingPage } from "../../_shared";

const dayLabel = (d: number) => `${d} ${d === 1 ? "Day" : "Days"}`;

/**
 * Figma "Boost Event" payment: event, fixed package (GET /boosts/packages + /boosts/quote), Start, Order Summary,
 * funding (marketing balance or card via Stripe) → POST /organizations/:orgId/boosts → moderator review.
 */
export function CreateBoost() {
  const router = useRouter();
  const toast = useToast();
  const preset = useSearchParams().get("event");
  const { hydrated, orgId } = useActiveOrg();
  const [events, setEvents] = useState<EventDto[] | null>(null);
  const [packages, setPackages] = useState<BoostPackagesDto | null>(null);
  const [quote, setQuote] = useState<BoostQuoteDto | null>(null);
  const [marketing, setMarketing] = useState<number | null>(null);
  const [eventId, setEventId] = useState("");
  const [days, setDays] = useState("3");
  const [start, setStart] = useState<"now" | "schedule">("now");
  const [date, setDate] = useState("");
  const [funding, setFunding] = useState<"wallet" | "card">("wallet");
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState<{ clientSecret: string; publishableKey: string } | null>(null);
  // a retried tap of the same request reuses its idempotency key; a changed request gets a new one
  const idem = useRef<{ sig: string; key: string } | null>(null);
  const back = "/organizer/marketing/boost";

  useEffect(() => {
    if (!orgId) return;
    api.events
      .mine({ tab: "live", limit: 100 })
      .then((r) => {
        const list = r.data.filter((e) => e.organizationId === orgId);
        setEvents(list);
        setEventId(preset && list.some((e) => e.id === preset) ? preset : (list[0]?.id ?? ""));
      })
      .catch((e) => {
        setEvents([]);
        toast(errorMessage(e), "error");
      });
    api.boosts
      .packages()
      .then((p) => {
        setPackages(p);
        if (p.packages.length && !p.packages.some((x) => x.days === 3)) setDays(String(p.packages[0].days));
      })
      .catch((e) => toast(errorMessage(e), "error"));
    api.wallet
      .get(orgId)
      .then((w) => setMarketing(w.marketing))
      .catch(() => setMarketing(null));
  }, [orgId, preset, toast]);

  useEffect(() => {
    let cancelled = false;
    api.boosts
      .quote(Number(days))
      .then((q) => !cancelled && setQuote(q))
      .catch(() => !cancelled && setQuote(null));
    return () => {
      cancelled = true;
    };
  }, [days]);

  const price = quote?.amount ?? packages?.packages.find((p) => String(p.days) === days)?.price ?? 0;
  const walletShort = marketing != null && marketing < price;

  const submit = async () => {
    if (!orgId) return;
    if (!eventId) return toast("Publish an event first", "error");
    if (start === "schedule" && !date) return toast("Pick a start date", "error");
    if (funding === "wallet" && walletShort) return toast("Your marketing balance is too low. Top up or pay by card.", "error");
    const sig = JSON.stringify([eventId, days, start, date, funding]);
    if (idem.current?.sig !== sig) idem.current = { sig, key: newIdempotencyKey() };
    setBusy(true);
    try {
      const boost = await api.boosts.create(
        orgId,
        {
          eventId,
          durationDays: Number(days),
          funding,
          startMode: start === "now" ? "immediately" : "scheduled",
          startAt: start === "schedule" ? new Date(`${date}T09:00:00`).toISOString() : undefined,
        },
        idem.current.key,
      );
      if (funding === "card" && boost.clientSecret) {
        const pk = await paymentsPublishableKey();
        if (!pk) throw new Error("Card payments aren't available right now. Pay from your marketing balance instead.");
        setPay({ clientSecret: boost.clientSecret, publishableKey: pk });
        return;
      }
      toast("Boost submitted. It starts once Nest approves it.", "success");
      router.push(back);
    } catch (e) {
      toast(
        isApiError(e, "PAYMENTS_UNAVAILABLE") ? "Card payments aren't available right now. Pay from your marketing balance instead." : errorMessage(e),
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const loading = !hydrated || (orgId && (!events || !packages));

  return (
    <MarketingPage title="Boost Event" sub="Paid event boosting." back={back}>
      {loading ? (
        <Spinner />
      ) : !orgId ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">Create an organization first.</p>
      ) : !events?.length ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">You have no live events to boost.</p>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,380px)_minmax(0,420px)] lg:justify-between">
          <div className="flex flex-col gap-6">
            <Field label="Event">
              <Select value={eventId} onChange={(e) => setEventId(e.target.value)} options={events.map((e) => ({ value: e.id, label: e.title }))} />
            </Field>
            <Field label="Boost Package" hint="Fixed packages; the boost must end before the event starts.">
              <Select
                value={days}
                onChange={(e) => setDays(e.target.value)}
                options={(packages?.packages ?? []).map((p) => ({ value: String(p.days), label: `${dayLabel(p.days)} · ${money(fromCents(p.price))}` }))}
              />
            </Field>
            <Field label="Start">
              <Select
                value={start}
                onChange={(e) => setStart(e.target.value as "now" | "schedule")}
                options={[
                  { value: "now", label: "Immediately" },
                  { value: "schedule", label: "Schedule" },
                ]}
              />
            </Field>
            {start === "schedule" && (
              <Field label="Start Date">
                <Input type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} className="[color-scheme:dark]" />
              </Field>
            )}
          </div>

          <div className="flex flex-col gap-4 rounded-[28px] bg-surface-2 p-5">
            <h3 className="text-[20px] font-semibold text-text">Order Summary</h3>
            <dl className="flex flex-col gap-2 text-[13px]">
              <Line label="Duration" value={dayLabel(Number(days)).toLowerCase()} />
              <Line label="Price per day" value={quote ? money(fromCents(quote.pricePerDay)) : "—"} />
              <Line label="Review" value="Starts after Nest approves it" />
              <div className="mt-1 flex justify-between text-[20px] font-semibold">
                <dt className="text-text">Total Payment</dt>
                <dd className="text-text">{money(fromCents(price))}</dd>
              </div>
            </dl>
            <h4 className="mt-2 text-[17px] font-semibold text-text">Payment method</h4>
            <div className="flex flex-col gap-2" role="radiogroup" aria-label="Payment method">
              <FundingOption
                active={funding === "wallet"}
                onClick={() => setFunding("wallet")}
                icon={<IconWallet size={20} className="text-accent" />}
                title="Marketing balance"
                sub={marketing == null ? "Reserved now, charged as it runs" : `${money(fromCents(marketing))} available${walletShort ? " · not enough" : ""}`}
              />
              <FundingOption
                active={funding === "card"}
                onClick={() => setFunding("card")}
                icon={<IconMastercard size={26} />}
                title="Debit/Credit Card"
                sub="One card payment via Stripe"
              />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <Button variant="white" size="lg" onClick={submit} loading={busy}>
                Boost payment
              </Button>
              <Button variant="primary" size="lg" href={back}>
                Skip boost
              </Button>
            </div>
          </div>
        </div>
      )}

      <StripePayModal
        open={!!pay}
        title="Pay for boost"
        clientSecret={pay?.clientSecret ?? null}
        publishableKey={pay?.publishableKey ?? null}
        amountLabel={money(fromCents(price))}
        returnPath={back}
        onClose={() => {
          setPay(null);
          toast("Payment not completed. You can cancel the unpaid boost from the list.", "info");
          router.push(back);
        }}
        onPaid={() => {
          setPay(null);
          toast("Boost paid. It starts once Nest approves it.", "success");
          router.push(back);
        }}
      />
    </MarketingPage>
  );
}

function FundingOption({ active, onClick, icon, title, sub }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string; sub: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn("flex h-16 items-center gap-3 rounded-full border-[1.5px] bg-surface px-4 text-left transition", active ? "border-accent" : "border-transparent hover:bg-surface-3")}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#2a1a0c]">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-medium text-text">{title}</span>
        <span className="truncate text-xs text-muted">{sub}</span>
      </span>
    </button>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted">{label}</dt>
      <dd className="text-text">{value}</dd>
    </div>
  );
}
