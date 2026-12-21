"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { fromCents } from "@/lib/api";
import { money } from "@/lib/data";
import { cn } from "@/lib/utils";
import { useActiveOrg, useOrgWallet } from "@/lib/wallet-store";
import { Button } from "@/components/ui/button";
import { IconChevronRight } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/primitives";
import {
  CancelWithdrawalButton,
  TransactionRow,
  TX_TABS,
  WalletLoading,
  WalletReady,
  WithdrawBlockers,
  WithdrawModal,
  type TxTab,
} from "@/app/(flow)/organizer/wallet/_components/wallet-ui";
import { PayoutAccount } from "@/app/(flow)/organizer/wallet/_components/payout-account";

/* ------------------------------------------------------------------ */
/* Bank Accounts (payout account on Stripe Express — no bank form in the app) */
/* ------------------------------------------------------------------ */

export function BankAccountsPanel() {
  return (
    <WalletReady>
      <div className="flex flex-col gap-5">
        <div className="mb-1">
          <h3 className="text-[16px] font-semibold text-text">Payout Account</h3>
          <p className="text-xs text-dim">Your bank details are entered and stored securely on Stripe.</p>
        </div>
        <Suspense fallback={<WalletLoading />}>
          <PayoutAccount panel />
        </Suspense>
      </div>
    </WalletReady>
  );
}

/* ------------------------------------------------------------------ */
/* Wallet (Figma: balance + Withdraw, My Transactions History, Transactions / Pending) */
/* ------------------------------------------------------------------ */

export function WalletPanel() {
  return (
    <WalletReady>
      <Wallet />
    </WalletReady>
  );
}

function Wallet() {
  const { orgId, isOwner } = useActiveOrg();
  const { wallet, rows, loading, reload } = useOrgWallet(orgId, { limit: 20 });
  const [tab, setTab] = useState<TxTab>("completed");
  const [withdraw, setWithdraw] = useState(false);

  if (loading && !wallet) return <WalletLoading />;

  const list = rows.filter((t) => t.status === tab);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 rounded-[20px] border border-white/10 bg-[#0d0d0d] px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted">Account Balance</p>
            <p className="truncate text-[24px] font-bold text-text sm:text-[28px]">{money(fromCents(wallet?.available ?? 0))}</p>
          </div>
          <Button size="sm" onClick={() => setWithdraw(true)} disabled={!wallet?.withdrawal.canWithdraw} className="shrink-0 px-5">
            Withdraw
          </Button>
        </div>
        {wallet && (
          <p className="text-xs text-dim">
            {money(fromCents(wallet.pendingEarnings))} pending · {money(fromCents(wallet.marketing))} marketing balance
          </p>
        )}
        <WithdrawBlockers wallet={wallet} />
      </div>

      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-text">
          My Transactions History
          <span className="h-2.5 w-2.5 rounded-full bg-accent" aria-hidden />
        </h3>
        <Link
          href="/organizer/wallet/transactions"
          className="grid h-8 w-8 place-items-center rounded-full bg-accent text-white transition hover:brightness-110"
          aria-label="Open full transaction history"
          title="Full history"
        >
          <IconChevronRight size={16} />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-full bg-[#0d0d0d] p-1" role="tablist">
        {TX_TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={cn("h-10 rounded-full text-[13px] font-medium transition", tab === t.value ? "bg-accent text-white" : "text-muted hover:text-text")}
          >
            {t.label}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <EmptyState title={tab === "pending" ? "No pending transactions" : "No transactions yet"} />
      ) : (
        <div className="flex flex-col">
          {list.map((tx) => (
            <TransactionRow
              key={tx.id}
              tx={tx}
              action={isOwner && tx.withdrawalId ? <CancelWithdrawalButton id={tx.withdrawalId} onDone={reload} /> : undefined}
            />
          ))}
        </div>
      )}

      {orgId && <WithdrawModal open={withdraw} onClose={() => setWithdraw(false)} orgId={orgId} wallet={wallet} onDone={reload} />}
    </div>
  );
}
