"use client";

import { useMemo, useState } from "react";
import { sameDay, useActiveOrg, useOrgWallet } from "@/lib/wallet-store";
import { FlowPage } from "@/components/shell/flow-layout";
import { PillTabs } from "@/components/ui/form";
import { DisplayTitle, EmptyState } from "@/components/ui/primitives";
import { CancelWithdrawalButton, DatePill, TX_TABS, TransactionRow, WalletLoading, WalletReady, type TxTab } from "../_components/wallet-ui";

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
          <Transactions />
        </WalletReady>
      </div>
    </FlowPage>
  );
}

function Transactions() {
  const { orgId, isOwner } = useActiveOrg();
  const { rows: transactions, loading, reload } = useOrgWallet(orgId);
  const [tab, setTab] = useState<TxTab>("completed");
  const [date, setDate] = useState(() => new Date());

  // pending requests stay listed until they're resolved, whatever day they were made
  const rows = useMemo(
    () => transactions.filter((t) => t.status === tab && (tab === "pending" || sameDay(new Date(t.at), date))),
    [transactions, tab, date],
  );
  const isToday = sameDay(date, new Date());
  const label = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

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
      <PillTabs<TxTab> size="md" tabs={TX_TABS} value={tab} onChange={setTab} />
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
