"use client";

import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { fromCents } from "@/lib/api";
import { money } from "@/lib/data";
import { useActiveOrg, useOrgWallet, walletEventId } from "@/lib/wallet-store";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { PillTabs } from "@/components/ui/form";
import { IconChevronRight } from "@/components/ui/icons";
import { DisplayTitle, EmptyState } from "@/components/ui/primitives";
import {
  CancelWithdrawalButton,
  IconBank,
  IconReceipt,
  IconWallet,
  TX_TABS,
  TransactionRow,
  WalletLoading,
  WalletReady,
  WithdrawBlockers,
  WithdrawModal,
  payoutStatusText,
  StripePayoutsSection,
  useStripeReturn,
  type TxTab,
} from "./_components/wallet-ui";

const PREVIEW_COUNT = 6;

export default function WalletPage() {
  return (
    <FlowPage title="Back" backHref="/settings" width="lg">
      <div className="flex flex-col gap-7">
        <DisplayTitle>My Wallet</DisplayTitle>
        <WalletReady>
          <Suspense fallback={<WalletLoading />}>
            <Wallet />
          </Suspense>
        </WalletReady>
      </div>
    </FlowPage>
  );
}

function Wallet() {
  const { orgId, isOwner } = useActiveOrg();
  const { wallet, rows: all, loading, error, reload } = useOrgWallet(orgId);
  const [tab, setTab] = useState<TxTab>("completed");
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  useStripeReturn(orgId, reload);

  const rows = useMemo(() => all.filter((t) => t.status === tab).slice(0, PREVIEW_COUNT), [all, tab]);
  const pendingCount = useMemo(() => all.filter((t) => t.status === "pending").length, [all]);

  if (loading && !wallet) return <WalletLoading />;
  if (!wallet) {
    return <EmptyState title="Couldn't load your wallet" sub={error ?? undefined} action={<Button onClick={reload}>Try again</Button>} />;
  }

  const balances = [
    { label: "Withdrawable", value: wallet.withdrawable },
    { label: "Pending", value: wallet.pendingEarnings },
    { label: "On hold", value: wallet.held },
    { label: "Reserved", value: wallet.reserved },
    { label: "Owed to Nest", value: wallet.owed },
    { label: "Marketing balance", value: wallet.marketing },
  ];

  return (
    <>
      {/* Balance card */}
      <div className="relative overflow-hidden rounded-[28px] bg-surface-2 p-6 sm:p-8">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: "linear-gradient(215deg, rgba(255,107,0,0.55) 0%, rgba(255,107,0,0.12) 40%, transparent 75%)" }}
        />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-black/35 text-accent">
                <IconWallet size={17} />
              </span>
              <span className="text-sm text-muted">Account balance</span>
            </div>
            <p className="mt-3 break-words font-display text-[40px] font-extrabold leading-none tracking-tight text-text sm:text-[52px]">
              {money(fromCents(wallet.available))}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 md:w-[320px] md:shrink-0">
            <Button variant="white" block onClick={() => setWithdrawOpen(true)} disabled={!wallet.withdrawal.canWithdraw}>
              Withdraw
            </Button>
            {isOwner ? (
              <Button variant="primary" block href="/organizer/wallet/select-card" className="w-full">
                Deposit
              </Button>
            ) : (
              <Button variant="primary" block disabled>
                Deposit
              </Button>
            )}
          </div>
        </div>
        <WithdrawBlockers wallet={wallet} className="relative mt-4 md:text-right" />
      </div>

      {/* Balance breakdown */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {balances.map((b) => (
          <div key={b.label} className="flex flex-col gap-1 rounded-[20px] bg-surface-2 px-4 py-3">
            <span className="text-xs text-muted">{b.label}</span>
            <span className="truncate text-[18px] font-semibold text-text">{money(fromCents(b.value))}</span>
          </div>
        ))}
      </div>

      {/* Shortcuts */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Shortcut href="/organizer/wallet/bank-accounts" icon={<IconBank size={20} />} title="Bank Accounts" sub={payoutStatusText(wallet)} />
        <Shortcut
          href="/organizer/wallet/transactions"
          icon={<IconReceipt size={20} />}
          title="Transactions History"
          sub={pendingCount ? `${pendingCount} pending` : "All caught up"}
        />
      </div>

      {/* Per-event earnings */}
      {wallet.events.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-text">Earnings by event</h2>
          <div className="flex flex-col gap-2">
            {wallet.events.map((e, i) => (
              <div key={walletEventId(e) ?? i} className="flex items-center gap-3 rounded-[20px] bg-surface-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-text">{e.eventTitle ?? "Event"}</p>
                  <p className="truncate text-xs text-dim">
                    {e.held
                      ? "On hold"
                      : e.pending > 0 && e.maturesAt
                        ? `Available ${new Date(e.maturesAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
                        : "Matured"}
                    {e.reserved > 0 ? ` · ${money(fromCents(e.reserved))} reserved` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[15px] font-semibold text-text">{money(fromCents(e.available))}</p>
                  {e.pending > 0 && <p className="text-[11px] text-dim">+{money(fromCents(e.pending))} pending</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stripe Express balance + latest bank payouts (owner, connected account) */}
      {isOwner && wallet.payoutAccount.connected && <StripePayoutsSection orgId={orgId} preview={3} viewAllHref="/organizer/wallet/transactions?tab=payouts" />}

      {/* History preview */}
      <div className="flex flex-col gap-4">
        <PillTabs<TxTab> size="md" tabs={TX_TABS} value={tab} onChange={setTab} className="max-w-[420px]" />
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-text">My Transactions History</h2>
          <Link href="/organizer/wallet/transactions" className="shrink-0 text-sm font-medium text-accent hover:underline">
            View all
          </Link>
        </div>
        {rows.length === 0 ? (
          <EmptyState
            title={tab === "pending" ? "Nothing pending" : "No transactions yet"}
            sub={tab === "pending" ? "Deposit and withdrawal requests will show up here." : "Ticket payouts and transfers will show up here."}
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

      {orgId && <WithdrawModal open={withdrawOpen} onClose={() => setWithdrawOpen(false)} orgId={orgId} wallet={wallet} onDone={reload} />}
    </>
  );
}

function Shortcut({ href, icon, title, sub }: { href: string; icon: React.ReactNode; title: string; sub: string }) {
  return (
    <Link href={href} className="group flex items-center gap-4 rounded-[24px] bg-surface-2 p-4 transition hover:bg-surface">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black text-accent">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-text">{title}</span>
        <span className="block truncate text-xs text-dim">{sub}</span>
      </span>
      <IconChevronRight size={18} className="shrink-0 text-dim transition group-hover:text-text" />
    </Link>
  );
}
