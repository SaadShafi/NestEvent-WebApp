"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type SVGProps } from "react";
import { api, errorMessage, fromCents, isApiError, newIdempotencyKey, toCents } from "@/lib/api";
import type { DepositDto, StatusChangeDto, WalletDto, WithdrawalDto } from "@/lib/api/types";
import { money } from "@/lib/data";
import { cn } from "@/lib/utils";
import {
  DEPOSIT_STATUS,
  parseMoney,
  sanitizeAmount,
  signedAmount,
  STRIPE_PAYOUT_STATUS,
  transactionTime,
  useActiveOrg,
  useStripePayouts,
  WITHDRAWAL_STATUS,
  withdrawReasons,
  type CardBrand,
  type WalletTransaction,
} from "@/lib/wallet-store";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { IconCalendar, IconCheckCircle, IconMastercard } from "@/components/ui/icons";
import { Avatar, EmptyState, Modal, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

/* ------------------------------------------------------------------ */
/* Local icons (kept out of components/ui/icons.tsx on purpose) */
/* ------------------------------------------------------------------ */

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 20) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

export const IconWallet = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2H5" />
    <path d="M17 14.5h.01" strokeWidth={2.6} />
  </svg>
);

export const IconBank = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M3 9.5 12 4l9 5.5M4.5 10v8M9.5 10v8M14.5 10v8M19.5 10v8M3 20.5h18" />
  </svg>
);

export const IconReceipt = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p}>
    <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" />
    <path d="M9 8h6M9 12h6M9 16h3" />
  </svg>
);

export const IconArrowUpRight = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p} strokeWidth={2}>
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);

export const IconArrowDownLeft = ({ size, ...p }: P) => (
  <svg {...base(size)} {...p} strokeWidth={2}>
    <path d="M17 7 7 17M16 17H7V8" />
  </svg>
);

/** Brand glyph for a payment method (Mastercard reuses the shared two-circle mark). */
export function BrandIcon({ brand, size = 22 }: { brand: CardBrand; size?: number }) {
  if (brand === "mastercard") return <IconMastercard size={size * 1.3} />;
  const glyph: Record<Exclude<CardBrand, "mastercard">, ReactNode> = {
    visa: <span className="text-[11px] font-extrabold italic tracking-tight">VISA</span>,
    paypal: <span className="text-[15px] font-extrabold italic">P</span>,
    stripe: <span className="text-[15px] font-extrabold">S</span>,
    applepay: (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9-.7 0-1.8-.8-3-.8-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.8ZM14.1 5.8c.6-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.1 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4Z" />
      </svg>
    ),
    googlepay: <span className="text-[15px] font-extrabold">G</span>,
  };
  return <span className="grid place-items-center text-text">{glyph[brand]}</span>;
}


export interface PayMethod {
  id: string;
  brand: CardBrand;
  label: string;
  fee?: string;
}

/** Methods the Stripe Payment Element offers (GET /payments/config: paymentMethods + wallets). */
export const PAY_METHODS: Record<string, PayMethod> = {
  card: { id: "card", brand: "mastercard", label: "Debit/Credit Card" },
  apple_pay: { id: "apple_pay", brand: "applepay", label: "Apple Pay", fee: "No Fee" },
  google_pay: { id: "google_pay", brand: "googlepay", label: "Google Pay", fee: "No Fee" },
};

/* ------------------------------------------------------------------ */
/* Gate: store hydrated + an active organization */
/* ------------------------------------------------------------------ */

export function WalletReady({ children }: { children: ReactNode }) {
  // `hydrated` is false in the server snapshot, so SSR and the first client render agree.
  const { hydrated, orgId } = useActiveOrg();
  if (!hydrated) return <WalletLoading />;
  if (!orgId) {
    return (
      <EmptyState
        title="No organization yet"
        sub="Create an organization to receive ticket earnings and withdraw them."
        action={<Button href="/organizer/organization/new">Create Organization</Button>}
      />
    );
  }
  return <>{children}</>;
}

export function WalletLoading() {
  return (
    <div className="grid place-items-center py-10">
      <Spinner />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stripe Express payout account */
/* ------------------------------------------------------------------ */

const payoutError = (e: unknown) =>
  isApiError(e, "PAYMENTS_UNAVAILABLE") ? "Stripe payouts aren't available right now. Please try again later." : errorMessage(e);

/** POST /organizations/:orgId/stripe/onboarding-link → Stripe-hosted onboarding (comes back to the wallet). */
export async function openPayoutOnboarding(orgId: string) {
  const { url } = await api.organizations.stripeOnboardingLink(orgId);
  window.location.href = url;
}

/** POST /organizations/:orgId/stripe/dashboard-link → Stripe Express dashboard (bank details, payouts). */
export async function openPayoutDashboard(orgId: string) {
  const { url } = await api.organizations.stripeDashboardLink(orgId);
  window.location.href = url;
}

/** Connect payouts / Manage bank account button pair state. */
export function usePayoutActions(orgId: string | null) {
  const toast = useToast();
  const [busy, setBusy] = useState<"connect" | "manage" | null>(null);
  const run = async (kind: "connect" | "manage") => {
    if (!orgId) return;
    setBusy(kind);
    try {
      await (kind === "connect" ? openPayoutOnboarding(orgId) : openPayoutDashboard(orgId));
    } catch (e) {
      toast(payoutError(e), "error");
      setBusy(null);
    }
  };
  return { busy, connect: () => run("connect"), manage: () => run("manage") };
}

/**
 * Back from Stripe onboarding (`?stripe=return` / `?stripe=refresh`): sync the account with
 * GET /stripe/status?refresh=true, then drop the query and reload the screen's data.
 * Callers must sit inside <Suspense> (useSearchParams).
 */
export function useStripeReturn(orgId: string | null, onSynced: () => void) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const flag = params.get("stripe");
  const done = useRef(false);
  const cb = useRef(onSynced);
  useEffect(() => {
    cb.current = onSynced;
  });
  useEffect(() => {
    if (!orgId || !flag || done.current) return;
    done.current = true;
    api.organizations
      .stripeStatus(orgId, true)
      .then((s) => {
        if (s.payoutsEnabled) toast("Payout account connected", "success");
        else if (flag === "refresh") toast("The Stripe link expired. Continue setup to finish connecting payouts.", "info");
        else toast("Stripe still needs a few details before payouts are enabled", "info");
      })
      .catch((e) => toast(payoutError(e), "error"))
      .finally(() => {
        cb.current();
        router.replace(pathname);
      });
  }, [orgId, flag, toast, router, pathname]);
}

/** Text for the payout account row. */
export function payoutStatusText(w: WalletDto | null) {
  const p = w?.payoutAccount;
  if (!p?.connected) return "Connect a payout account";
  if (p.payoutsEnabled) return "Payouts enabled · Bank details on Stripe";
  if (p.detailsSubmitted) return "Stripe is reviewing your details";
  return "Finish setting up payouts on Stripe";
}

/* ------------------------------------------------------------------ */
/* Pieces */
/* ------------------------------------------------------------------ */

export type TxTab = "completed" | "pending";
export const TX_TABS: { value: TxTab; label: string }[] = [
  { value: "completed", label: "Transactions" },
  { value: "pending", label: "Pending" },
];

/** Reasons Withdraw is disabled (wallet.withdrawal.reasons). */
export function WithdrawBlockers({ wallet, className }: { wallet: WalletDto | null; className?: string }) {
  if (!wallet || wallet.withdrawal.canWithdraw) return null;
  const reasons = withdrawReasons(wallet);
  if (!reasons.length) return null;
  return (
    <ul className={cn("flex flex-col gap-1 text-xs text-muted", className)}>
      {reasons.map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ul>
  );
}

/** Cancel a pending withdrawal request (owner) — POST /withdrawals/:id/cancel. */
export function CancelWithdrawalButton({ id, onDone }: { id: string; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        try {
          await api.withdrawals.cancel(id);
          toast("Withdrawal cancelled. The funds are back in your available balance.", "success");
          onDone();
        } catch (e) {
          toast(errorMessage(e), "error");
        } finally {
          setBusy(false);
        }
      }}
      className="mt-1 text-[11px] font-medium text-danger hover:underline disabled:opacity-50"
    >
      {busy ? "Cancelling…" : "Cancel"}
    </button>
  );
}

/** Avatar + name/role on the left, signed amount + time on the right. Withdrawal / deposit rows open their detail. */
export function TransactionRow({ tx, action }: { tx: WalletTransaction; action?: ReactNode }) {
  const positive = tx.amount >= 0;
  const [open, setOpen] = useState(false);
  const clickable = !!tx.detail;
  return (
    <>
    <div
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? () => setOpen(true) : undefined}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setOpen(true);
              }
            }
          : undefined
      }
      className={cn("flex items-center gap-3 rounded-[22px] px-2 py-3 transition hover:bg-surface-2 sm:gap-4 sm:px-3", clickable && "cursor-pointer")}
    >
      {tx.avatar ? (
        <Avatar src={tx.avatar} alt={tx.name} size={44} />
      ) : (
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
          {positive ? <IconArrowDownLeft size={18} /> : <IconArrowUpRight size={18} />}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold text-text">{tx.name}</p>
        <p className="truncate text-xs text-dim">{tx.role}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className={cn("text-[15px] font-semibold sm:text-base", tx.muted ? "text-dim line-through" : positive ? "text-success" : "text-danger")}>
          {signedAmount(tx.amount)}
        </p>
        <p className="text-[11px] text-dim sm:text-xs">{transactionTime(tx.at)}</p>
        {action}
      </div>
    </div>
    {tx.detail && <RequestDetailModal open={open} onClose={() => setOpen(false)} detail={tx.detail} />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Withdrawal / deposit detail with status history */
/* ------------------------------------------------------------------ */

const statusText = (kind: "withdrawal" | "deposit", status: string) =>
  (kind === "withdrawal" ? (WITHDRAWAL_STATUS as Record<string, string>)[status] : (DEPOSIT_STATUS as Record<string, string>)[status]) ??
  status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

const fullTime = (iso?: string) =>
  iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";

/** GET /withdrawals/:id or GET /deposits/:id → amount, status, reasons and the status history. */
export function RequestDetailModal({ open, onClose, detail }: { open: boolean; onClose: () => void; detail: { kind: "withdrawal" | "deposit"; id: string } }) {
  const [state, setState] = useState<{ id: string; data?: WithdrawalDto | DepositDto; error?: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    (detail.kind === "withdrawal" ? api.withdrawals.get(detail.id) : api.deposits.get(detail.id)).then(
      (data) => alive && setState({ id: detail.id, data }),
      (e) => alive && setState({ id: detail.id, error: errorMessage(e) }),
    );
    return () => {
      alive = false;
    };
  }, [open, detail.kind, detail.id]);

  const cur = state?.id === detail.id ? state : null;
  const d = cur?.data;
  const w = detail.kind === "withdrawal" ? (d as WithdrawalDto | undefined) : undefined;
  const dep = detail.kind === "deposit" ? (d as DepositDto | undefined) : undefined;
  const reason = w ? w.holdReason || w.rejectReason || w.failureReason : dep ? dep.rejectReason || dep.lastFailureReason : undefined;
  const history: StatusChangeDto[] = [...(d?.history ?? [])].sort((a, b) => b.at.localeCompare(a.at));
  const rows: [string, string][] = d
    ? [
        ["Requested", fullTime(d.createdAt)],
        ...(w?.transferredAt ? ([["Sent to bank", fullTime(w.transferredAt)]] as [string, string][]) : []),
        ...(d.paidAt ? ([[detail.kind === "withdrawal" ? "Paid" : "Card charged", fullTime(d.paidAt)]] as [string, string][]) : []),
        ...(dep?.reviewedAt ? ([["Reviewed", fullTime(dep.reviewedAt)]] as [string, string][]) : []),
        ...(w?.allocations?.length ? ([["From events", `${w.allocations.length} event${w.allocations.length === 1 ? "" : "s"}`]] as [string, string][]) : []),
        ["Reference", d.id],
      ]
    : [];

  return (
    <Modal open={open} onClose={onClose} title={detail.kind === "withdrawal" ? "Withdrawal" : "Marketing deposit"}>
      {!cur ? (
        <WalletLoading />
      ) : !d ? (
        <p className="text-sm text-danger">{cur.error}</p>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="rounded-[22px] bg-surface-2 px-5 py-4">
            <p className="text-xs text-dim">{statusText(detail.kind, d.status)}</p>
            <p className={cn("font-display text-[28px] font-bold", detail.kind === "withdrawal" ? "text-text" : "text-accent")}>{money(fromCents(d.amount))}</p>
            {reason && <p className="mt-1 text-sm text-danger">{reason}</p>}
          </div>
          <dl className="flex flex-col gap-2 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-muted">{k}</dt>
                <dd className="min-w-0 truncate text-right text-text">{v}</dd>
              </div>
            ))}
          </dl>
          {history.length > 0 && (
            <div className="flex flex-col gap-3">
              <h3 className="text-[15px] font-semibold text-text">Status history</h3>
              <ol className="flex flex-col gap-3 border-l border-white/10 pl-4">
                {history.map((h, i) => (
                  <li key={`${h.status}-${h.at}-${i}`} className="relative flex flex-col">
                    <span className={cn("absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full", i === 0 ? "bg-accent" : "bg-surface-3")} />
                    <span className="text-sm font-medium text-text">{statusText(detail.kind, h.status)}</span>
                    <span className="text-xs text-dim">{fullTime(h.at)}</span>
                    {h.reason && <span className="text-xs text-muted">{h.reason}</span>}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Stripe Express balance + payouts (owner, connected account) */
/* ------------------------------------------------------------------ */

const PAYOUT_TONE: Record<string, string> = {
  paid: "text-success",
  failed: "text-danger",
  canceled: "text-dim",
};

const sumCurrency = (list: { amount: number; currency: string }[] | undefined) =>
  (list ?? []).map((b) => `${money(fromCents(b.amount))}${b.currency && b.currency !== "USD" ? ` ${b.currency}` : ""}`).join(" + ") || money(0);

/**
 * Raw Stripe view of the connected payout account: GET /stripe/balance and /stripe/payouts.
 * `preview` shows the newest few with a link to the full list.
 */
export function StripePayoutsSection({ orgId, preview, viewAllHref }: { orgId: string | null; preview?: number; viewAllHref?: string }) {
  const toast = useToast();
  const data = useStripePayouts(orgId, preview ?? 20);
  if (!orgId) return null;
  if (data.loading) return <WalletLoading />;
  if (data.error) {
    // not connected yet / Stripe switched off: the payout account row already explains what to do
    if (isApiError(data.error, "STRIPE_NOT_CONNECTED")) return null;
    return <p className="rounded-[20px] bg-surface-2 px-5 py-4 text-sm text-dim">{payoutError(data.error)}</p>;
  }
  const rows = preview ? data.payouts.slice(0, preview) : data.payouts;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-text">Bank payouts</h2>
        {viewAllHref && data.payouts.length > 0 && (
          <Link href={viewAllHref} className="shrink-0 text-sm font-medium text-accent hover:underline">
            View all
          </Link>
        )}
      </div>
      {data.balance && (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1 rounded-[20px] bg-surface-2 px-4 py-3">
            <span className="text-xs text-muted">On Stripe · available</span>
            <span className="truncate text-[18px] font-semibold text-text">{sumCurrency(data.balance.available)}</span>
          </div>
          <div className="flex flex-col gap-1 rounded-[20px] bg-surface-2 px-4 py-3">
            <span className="text-xs text-muted">On Stripe · pending</span>
            <span className="truncate text-[18px] font-semibold text-text">{sumCurrency(data.balance.pending)}</span>
          </div>
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState title="No payouts yet" sub="Money Stripe sends to your bank account shows up here." />
      ) : (
        <div className="flex flex-col">
          {rows.map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-[22px] px-2 py-3 transition hover:bg-surface-2 sm:gap-4 sm:px-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
                <IconBank size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-text">{p.description || (p.method === "instant" ? "Instant payout" : "Bank payout")}</p>
                <p className={cn("truncate text-xs", PAYOUT_TONE[p.status] ?? "text-dim")}>
                  {STRIPE_PAYOUT_STATUS[p.status] ?? p.status}
                  <span className="text-dim"> · arrives {new Date(p.arrivalDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className={cn("text-[15px] font-semibold sm:text-base", p.status === "failed" || p.status === "canceled" ? "text-dim line-through" : "text-text")}>
                  {money(fromCents(p.amount))}
                </p>
                <p className="text-[11px] text-dim sm:text-xs">{transactionTime(p.createdAt)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
      {!preview && data.hasMore && (
        <div className="flex justify-center">
          <Button variant="ghost" size="sm" loading={data.loadingMore} onClick={() => data.loadMore().catch((e) => toast(payoutError(e), "error"))}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}

const toInputDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "Thursday, Nov 4, 2025" pill with a calendar icon; clicking opens the native date picker. */
export function DatePill({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  return (
    <label className="relative flex h-13 cursor-pointer items-center gap-3 rounded-full bg-surface px-5 transition hover:bg-surface-3">
      <span className="flex-1 truncate text-sm font-medium text-text">
        {value.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" })}
      </span>
      <IconCalendar size={18} className="text-accent" />
      <input
        type="date"
        aria-label="Change date"
        value={toInputDate(value)}
        onChange={(e) => {
          if (!e.target.value) return;
          const [y, m, d] = e.target.value.split("-").map(Number);
          onChange(new Date(y, m - 1, d));
        }}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            /* unsupported: the native input still opens on focus */
          }
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [color-scheme:dark]"
      />
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Withdraw modal (port of WithdrawSheet) */
/* ------------------------------------------------------------------ */

type WithdrawStep = "amount" | "confirm" | "done";
const WITHDRAW_TITLE: Record<WithdrawStep, string> = { amount: "Withdraw", confirm: "Confirm Withdrawal", done: "" };

/** Figma Withdraw Amount → Confirm Withdrawal → Withdrawal Requested (POST /organizations/:orgId/withdrawals). */
export function WithdrawModal({
  open,
  onClose,
  orgId,
  wallet,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  orgId: string;
  wallet: WalletDto | null;
  onDone?: () => void;
}) {
  const [step, setStep] = useState<WithdrawStep>("amount");
  const close = () => {
    onClose();
    setStep("amount");
  };
  return (
    <Modal open={open} onClose={close} title={WITHDRAW_TITLE[step] || undefined} hideClose={step === "done"}>
      {/* Remount per open so the form resets each time. */}
      {open && wallet && <WithdrawFlow step={step} setStep={setStep} onClose={close} orgId={orgId} wallet={wallet} onDone={onDone} />}
    </Modal>
  );
}

function PayoutChoice({ wallet, active, manage }: { wallet: WalletDto; active: boolean; manage?: () => void }) {
  return (
    <div className={cn("flex w-full items-center gap-3 rounded-[20px] border bg-surface-2 px-4 py-3 text-left transition", active ? "border-accent" : "border-transparent")}>
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#2a1a0c] text-accent">
        <IconBank size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-semibold text-text">Stripe payout account</span>
        <span className="truncate text-xs text-muted">{payoutStatusText(wallet)}</span>
      </span>
      {manage && (
        <button type="button" onClick={manage} className="shrink-0 text-xs font-medium text-accent hover:underline">
          Manage
        </button>
      )}
    </div>
  );
}

function WithdrawFlow({
  step,
  setStep,
  onClose,
  orgId,
  wallet,
  onDone,
}: {
  step: WithdrawStep;
  setStep: (s: WithdrawStep) => void;
  onClose: () => void;
  orgId: string;
  wallet: WalletDto;
  onDone?: () => void;
}) {
  const toast = useToast();
  const payout = usePayoutActions(orgId);
  const max = fromCents(wallet.withdrawal.maxAmount);
  const min = fromCents(wallet.withdrawal.minimum || wallet.minimumWithdrawal);
  const [amount, setAmount] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; bank?: string }>({});
  const [busy, setBusy] = useState(false);
  // one key per request so a retried Confirm never creates two withdrawals
  const [key] = useState(newIdempotencyKey);
  const value = parseMoney(amount);

  const next = () => {
    const errs: typeof errors = {};
    if (value <= 0) errs.amount = "Enter an amount to withdraw";
    else if (value < min) errs.amount = `The minimum withdrawal is ${money(min)}`;
    else if (value > max) errs.amount = `Amount exceeds your withdrawable balance of ${money(max)}`;
    if (!wallet.payoutAccount.payoutsEnabled) errs.bank = "Connect your payout account first";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setStep("confirm");
  };

  const confirm = async () => {
    setBusy(true);
    try {
      await api.withdrawals.create(orgId, toCents(value), key);
      toast(`Withdrawal of ${money(value)} requested`, "success");
      setStep("done");
      onDone?.();
    } catch (e) {
      toast(errorMessage(e), "error");
      setStep("amount");
    } finally {
      setBusy(false);
    }
  };

  if (!wallet.withdrawal.canWithdraw) {
    return (
      <div className="flex flex-col gap-5">
        <div className="rounded-[22px] bg-surface-2 px-5 py-4">
          <p className="text-xs text-dim">Withdrawable balance</p>
          <p className="font-display text-[28px] font-bold text-accent">{money(fromCents(wallet.withdrawable))}</p>
        </div>
        <WithdrawBlockers wallet={wallet} className="text-sm" />
        {wallet.withdrawal.reasons.includes("PAYOUT_ACCOUNT_NOT_READY") && (
          <Button variant="white" size="lg" block loading={payout.busy === "connect"} onClick={payout.connect}>
            Connect payouts
          </Button>
        )}
      </div>
    );
  }

  if (step === "done") {
    return (
      <div className="flex flex-col items-center gap-4 pt-2 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-success/15 text-success">
          <IconCheckCircle size={34} />
        </span>
        <h2 className="text-[24px] font-semibold text-text">Withdrawal Requested</h2>
        <p className="text-sm text-muted">
          {money(value)} will be sent to your bank account. Please wait 24 to 48 hours for the admin to approve your request.
        </p>
        <Button variant="white" size="lg" block onClick={onClose} className="mt-2">
          Back to Wallet
        </Button>
      </div>
    );
  }

  if (step === "confirm") {
    return (
      <div className="flex flex-col gap-5">
        <p className="-mt-2 text-sm text-muted">
          <span className="font-semibold text-text">{money(value)}</span> will be sent to this bank account.
        </p>
        <PayoutChoice wallet={wallet} active />
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={() => setStep("amount")} disabled={busy}>
            Cancel
          </Button>
          <Button variant="white" onClick={confirm} loading={busy}>
            Confirm
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        next();
      }}
    >
      <div className="rounded-[22px] bg-surface-2 px-5 py-4">
        <p className="text-xs text-dim">Available balance</p>
        <p className="font-display text-[28px] font-bold text-accent">{money(max)}</p>
      </div>
      <Field label="Amount" error={errors.amount} hint={`Please enter the amount you want to withdraw (minimum ${money(min)})`}>
        <Input
          value={amount}
          onChange={(e) => {
            setAmount(sanitizeAmount(e.target.value));
            if (errors.amount) setErrors((x) => ({ ...x, amount: undefined }));
          }}
          inputMode="decimal"
          placeholder="0.00"
          left={<span>$</span>}
          invalid={!!errors.amount}
          autoFocus
        />
      </Field>
      <div className="-mt-2 flex flex-wrap gap-2">
        {[25, 50, 100].map((pct) => (
          <button
            key={pct}
            type="button"
            onClick={() => setAmount(((Math.floor(max * pct) / 100) || 0).toFixed(2))}
            className="h-9 rounded-full bg-surface px-4 text-xs font-medium text-muted transition hover:bg-surface-3 hover:text-text"
          >
            {pct === 100 ? "Max" : `${pct}%`}
          </button>
        ))}
      </div>
      <Field label="Withdraw To" error={errors.bank}>
        <PayoutChoice wallet={wallet} active manage={payout.manage} />
      </Field>
      <Button type="submit" variant="white" size="lg" block>
        Continue
      </Button>
    </form>
  );
}
