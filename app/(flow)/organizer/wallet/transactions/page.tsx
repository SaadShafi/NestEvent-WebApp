"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { sameDay, useActiveOrg, useOrgWallet } from "@/lib/wallet-store";
import { FlowPage } from "@/components/shell/flow-layout";
import { PillTabs } from "@/components/ui/form";
import { DisplayTitle, EmptyState } from "@/components/ui/primitives";
import { CancelWithdrawalButton, DatePill, StripePayoutsSection, TX_TABS, TransactionRow, WalletLoading, WalletReady, type TxTab } from "../_components/wallet-ui";

export default function TransactionsPage() {
  return (
    <FlowPage title="Back" backHref="/organizer/wallet" width="md">
      <div className="flex flex-col gap-7">
        <DisplayTitle>
          Transactions
          <br />
          History
        </DisplayTitle>
        <WalletReady>
          <Suspense fallback={<WalletLoading />}>
            <Transactions />
          </Suspense>
        </WalletReady>
      </div>
    </FlowPage>
  );
}

type Tab = TxTab | "payouts";

function Transactions() {
  const { orgId, isOwner } = useActiveOrg();
  const { wallet, rows: transactions, loading, reload } = useOrgWallet(orgId);
  // ?tab=payouts from the wallet's "Bank payouts" preview
  const initial = useSearchParams().get("tab");
  const [tab, setTab] = useState<Tab>(initial === "payouts" || initial === "pending" ? initial : "completed");
  // Stripe payouts of the connected account (GET /stripe/payouts) are owner-only
  const showPayouts = isOwner && !!wallet?.payoutAccount.connected;
  const tabs: { value: Tab; label: string }[] = showPayouts ? [...TX_TABS, { value: "payouts", label: "Bank Payouts" }] : TX_TABS;
  const [date, setDate] = useState(() => new Date());

  // pending requests stay listed until they're resolved, whatever day they were made
  const rows = useMemo(
    () => transactions.filter((t) => t.status === tab && (tab === "pending" || sameDay(new Date(t.at), date))),
    [transactions, tab, date],
  );
  const isToday = sameDay(date, new Date());
  const label = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  if (tab === "payouts" && showPayouts) {
    return (
      <div className="flex flex-col gap-4">
        <PillTabs<Tab> size="md" tabs={tabs} value={tab} onChange={setTab} />
        <StripePayoutsSection orgId={orgId} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <DatePill value={date} onChange={setDate} />
        </div>
        {!isToday && (
          <button
            type="button"
            onClick={() => setDate(new Date())}
            className="h-11 shrink-0 self-start rounded-full bg-surface px-5 text-sm font-medium text-muted transition hover:bg-surface-3 hover:text-text sm:self-auto"
          >
            Today
          </button>
        )}
      </div>
      <PillTabs<Tab> size="md" tabs={tabs} value={tab} onChange={setTab} />
      {loading ? (
        <WalletLoading />
      ) : rows.length === 0 ? (
        <EmptyState
          title={tab === "pending" ? "Nothing pending" : "No transactions"}
          sub={tab === "pending" ? "Deposit and withdrawal requests waiting for review show up here." : `No transactions on ${label}.`}
        />
      ) : (
        <div className="flex flex-col">
          {rows.map((t) => (
            <TransactionRow
              key={t.id}
              tx={t}
              action={isOwner && t.withdrawalId ? <CancelWithdrawalButton id={t.withdrawalId} onDone={reload} /> : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}
