"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, errorMessage, isApiError, newIdempotencyKey, toCents } from "@/lib/api";
import { paymentsPublishableKey } from "@/lib/api/stripe";
import { money } from "@/lib/data";
import { parseMoney, sanitizeAmount, useActiveOrg } from "@/lib/wallet-store";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/form";
import { IconCheck } from "@/components/ui/icons";
import { DisplayTitle, Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { BrandIcon, PAY_METHODS, WalletReady } from "../_components/wallet-ui";
import { StripePayModal } from "../_components/stripe-pay";

const QUICK_AMOUNTS = [100, 200, 400, 1000];
const MIN_DEPOSIT = 5;
const MAX_DEPOSIT = 1_000_000;

export default function DepositPage() {
  return (
    <FlowPage title="Back" backHref="/organizer/wallet/select-card" width="sm">
      <div className="flex flex-col gap-7">
        <DisplayTitle sub="Please enter the amount you want to deposit">Enter Amount</DisplayTitle>
        <Suspense fallback={null}>
          <WalletReady>
            <Deposit />
          </WalletReady>
        </Suspense>
      </div>
    </FlowPage>
  );
}

/** Marketing balance top-up: POST /organizations/:orgId/deposits → Stripe Payment Element → Nest Finance review. */
function Deposit() {
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const { orgId, isOwner } = useActiveOrg();
  const payment = PAY_METHODS[params.get("method") ?? ""] ?? PAY_METHODS.card;

  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cardsOn, setCardsOn] = useState(true);
  const [intent, setIntent] = useState<{ clientSecret: string; publishableKey: string; amount: number } | null>(null);
  // Stripe redirect-based confirmations (3-D Secure…) come back here with ?redirect_status=
  const redirectStatus = params.get("redirect_status");
  const [done, setDone] = useState<number | null>(() => (redirectStatus === "succeeded" || redirectStatus === "processing" ? 0 : null));
  // one key per amount so a retried tap never opens two deposits
  const [key, setKey] = useState(newIdempotencyKey);
  const value = parseMoney(amount);

  useEffect(() => {
    paymentsPublishableKey().then((k) => setCardsOn(!!k));
  }, []);

  useEffect(() => {
    if (redirectStatus === "failed") toast("Your card couldn't be charged", "error");
  }, [redirectStatus, toast]);

  const submit = async () => {
    let e = "";
    if (!isOwner) e = "Only the organization owner can add funds";
    else if (value <= 0) e = "Enter an amount to deposit";
    else if (value < MIN_DEPOSIT) e = `Minimum deposit is ${money(MIN_DEPOSIT)}`;
    else if (value > MAX_DEPOSIT) e = `Maximum deposit is ${money(MAX_DEPOSIT)}`;
    else if (!cardsOn) e = "Card payments aren't available right now";
    setError(e);
    if (e) {
      toast(e, "error");
      return;
    }
    if (!orgId) return;
    const rounded = Math.round(value * 100) / 100;
    setBusy(true);
    try {
      const res = await api.deposits.create(orgId, toCents(rounded), key);
      const pk = res.publishableKey ?? (await paymentsPublishableKey());
      if (res.clientSecret && pk) setIntent({ clientSecret: res.clientSecret, publishableKey: pk, amount: rounded });
      else setDone(rounded);
    } catch (err) {
      if (isApiError(err, "PAYMENTS_UNAVAILABLE")) {
        setCardsOn(false);
        toast("Card payments aren't available right now. Please try again later.", "error");
      } else toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const finish = () => {
    setDone(null);
    toast("Deposit submitted for review", "success");
    router.push("/organizer/wallet");
  };

  return (
    <>
      <form
        className="flex flex-col gap-6"
        onSubmit={(ev) => {
          ev.preventDefault();
          void submit();
        }}
      >
        <div className="flex flex-col items-center gap-2 rounded-[28px] bg-surface-2 px-4 py-8 sm:py-10">
          <label className="flex max-w-full items-center justify-center gap-1">
            <span className="font-display text-[32px] font-bold text-muted">$</span>
            <input
              value={amount}
              onChange={(ev) => {
                setAmount(sanitizeAmount(ev.target.value));
                setKey(newIdempotencyKey());
                if (error) setError("");
              }}
              inputMode="decimal"
              autoFocus
              placeholder="0.00"
              aria-label="Deposit amount"
              aria-invalid={!!error}
              className="w-full min-w-0 max-w-[260px] bg-transparent text-center font-display text-[44px] font-extrabold text-text caret-accent placeholder:text-dimmer sm:text-[52px]"
            />
          </label>
          {error ? (
            <p className="text-center text-xs text-danger">{error}</p>
          ) : (
            <p className="text-center text-xs text-dim">
              via {payment.label}
              {payment.fee ? ` · ${payment.fee}` : ""}
            </p>
          )}
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          {QUICK_AMOUNTS.map((q) => (
            <Chip
              key={q}
              active={value === q}
              onClick={() => {
                setAmount(String(q));
                setKey(newIdempotencyKey());
                setError("");
              }}
            >
              ${q}
            </Chip>
          ))}
        </div>

        <Link
          href="/organizer/wallet/select-card"
          className="flex items-center gap-3 rounded-full bg-surface px-5 py-3 transition hover:bg-surface-3"
        >
          <span className="grid w-8 shrink-0 place-items-center">
            <BrandIcon brand={payment.brand} size={18} />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm text-text">{payment.label}</span>
          <span className="shrink-0 text-xs font-medium text-accent">Change</span>
        </Link>

        <p className="text-center text-xs text-dim">
          Deposits fund your marketing balance (SMS blasts and boosts). They&apos;re credited after Nest Finance reviews the payment and can&apos;t be
          withdrawn. Minimum {money(MIN_DEPOSIT)}.
          {!isOwner && " Only the organization owner can add funds."}
          {!cardsOn && " Card payments aren't available right now."}
        </p>

        <Button type="submit" variant="white" size="lg" block loading={busy} disabled={!isOwner || !cardsOn}>
          Deposit
        </Button>
      </form>

      <StripePayModal
        open={!!intent}
        title="Pay by card"
        clientSecret={intent?.clientSecret ?? null}
        publishableKey={intent?.publishableKey ?? null}
        amountLabel={money(intent?.amount ?? 0)}
        returnPath="/organizer/wallet/deposit"
        onClose={() => setIntent(null)}
        onPaid={() => {
          setDone(intent?.amount ?? 0);
          setIntent(null);
        }}
      />

      <Modal open={done != null} onClose={finish} hideClose>
        <div className="flex flex-col items-center pt-2 text-center">
          <span className="mb-5 grid h-[76px] w-[76px] place-items-center rounded-full bg-success text-white">
            <IconCheck size={36} />
          </span>
          <h2 className="font-display text-[26px] font-bold text-text">Deposit submitted</h2>
          <p className="mt-2 max-w-sm text-sm text-muted">
            {done ? money(done) : "Your deposit"} will be added to your marketing balance once Nest Finance reviews the payment.
          </p>
          {!!done && <p className="my-5 font-display text-[40px] font-extrabold text-text">{money(done)}</p>}
          <Button type="button" variant="white" size="lg" block onClick={finish} className={done ? undefined : "mt-5"}>
            Back to Wallet
          </Button>
        </div>
      </Modal>
    </>
  );
}
