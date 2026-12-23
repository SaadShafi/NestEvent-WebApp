"use client";

/**
 * Organizer wallet helpers on top of the Nest API (GET /organizations/:orgId/wallet, ledger, withdrawals, deposits).
 * Balances and history live on the server; nothing here is persisted locally.
 */
import { useCallback, useEffect, useState } from "react";
import { api, fromCents } from "./api";
import type { DepositDto, StripeBalanceDto, StripePayoutDto, WalletDto, WalletTransactionDto, WithdrawalDto } from "./api/types";
import { useNest } from "./store";

/* ------------------------------------------------------------------ */
/* Types used by the wallet screens */
/* ------------------------------------------------------------------ */

export type TransactionStatus = "completed" | "pending";

export interface WalletTransaction {
  id: string;
  name: string;
  avatar?: string;
  role: string;
  /** Signed dollars: positive = money in, negative = money out. */
  amount: number;
  at: string;
  status: TransactionStatus;
  /** Not money that moved (rejected / failed requests): shown greyed out. */
  muted?: boolean;
  /** Pending withdrawal the owner may still cancel. */
  withdrawalId?: string;
  /** Withdrawal / deposit request behind the row (opens its detail with status history). */
  detail?: { kind: "withdrawal" | "deposit"; id: string };
}

export type CardBrand = "mastercard" | "visa" | "paypal" | "stripe" | "applepay" | "googlepay";

/* ------------------------------------------------------------------ */
/* Active organization */
/* ------------------------------------------------------------------ */

/** The organization the host is working in, and their role in it. */
export function useActiveOrg() {
  const hydrated = useNest((s) => s.hydrated);
  const orgId = useNest((s) => s.activeOrgId);
  const role = useNest((s) => s.myOrgs.find((o) => o.id === s.activeOrgId)?.role ?? null);
  return { hydrated, orgId, role, isOwner: role === "owner" };
}

/* ------------------------------------------------------------------ */
/* Labels */
/* ------------------------------------------------------------------ */

/** Why Withdraw is disabled (wallet.withdrawal.reasons, in display order). */
export const WITHDRAW_REASON_TEXT: Record<string, string> = {
  NOT_OWNER: "Only the organization owner can withdraw.",
  ORGANIZATION_SUSPENDED: "This organization is suspended.",
  PAYOUT_ACCOUNT_NOT_READY: "Connect your payout account to withdraw.",
  OUTSTANDING_BALANCE: "You owe Nest a balance; it is recovered from new earnings before you can withdraw.",
  NOTHING_AVAILABLE: "Nothing is available to withdraw yet. Earnings become available 72 hours after an event ends.",
  BELOW_MINIMUM: "Your available balance is below the minimum withdrawal.",
};

export const withdrawReasons = (w?: WalletDto | null) => (w?.withdrawal.reasons ?? []).map((r) => WITHDRAW_REASON_TEXT[r] ?? r);

let labelsLoad: Promise<Record<string, string>> | null = null;
/** GET /meta/contract → labels.walletTransactionTypes (loaded once per session). */
export function loadWalletTxLabels() {
  if (!labelsLoad) {
    labelsLoad = api.meta
      .contract()
      .then((c) => c.labels?.walletTransactionTypes ?? {})
      .catch(() => {
        labelsLoad = null;
        return {};
      });
  }
  return labelsLoad;
}

const humanize = (s: string) => s.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export const WITHDRAWAL_STATUS: Record<WithdrawalDto["status"], string> = {
  pending: "Waiting for approval",
  on_hold: "On hold",
  processing: "Processing",
  transferred: "Sent to bank",
  paid: "Paid",
  rejected: "Rejected",
  cancelled: "Cancelled",
  failed: "Failed",
};

export const DEPOSIT_STATUS: Record<DepositDto["status"], string> = {
  payment_pending: "Waiting for card payment",
  pending_review: "Waiting for Nest Finance review",
  approved: "Approved",
  rejected: "Rejected",
  refund_pending: "Refund pending",
  refunded: "Refunded",
  refund_failed: "Refund failed",
  payment_failed: "Payment failed",
};

/* ------------------------------------------------------------------ */
/* DTO → row */
/* ------------------------------------------------------------------ */

const eventIdOf = (e: WalletDto["events"][number]) => (typeof e.eventId === "string" ? e.eventId : e.eventId?.id);

/** Event id → title from the wallet's per-event rows. */
export const eventTitles = (w?: WalletDto | null) =>
  Object.fromEntries((w?.events ?? []).flatMap((e) => (eventIdOf(e) ? [[eventIdOf(e)!, e.eventTitle ?? "Event"]] : [])));

export const walletEventId = eventIdOf;

export function txFromApi(t: WalletTransactionDto, labels: Record<string, string>, titles: Record<string, string> = {}): WalletTransaction {
  const eventId = t.eventId ?? t.lines.find((l) => l.eventId)?.eventId;
  return {
    id: t.id,
    name: labels[t.type] ?? humanize(t.type),
    role: (eventId && titles[eventId]) || (t.type.startsWith("marketing") || t.type.startsWith("deposit") ? "Marketing balance" : "Wallet"),
    amount: fromCents(t.amount),
    at: t.createdAt,
    status: "completed",
    detail: t.refId && (t.refType === "withdrawal" || t.refType === "deposit") ? { kind: t.refType, id: t.refId } : undefined,
  };
}

/**
 * Requests whose money has not reached the bank: open ones, `failed` transfers (funds stay reserved until Finance
 * retries or rejects) and `transferred` ones whose bank payout failed (Connect `payout.failed` sets failureReason).
 */
export function withdrawalNeedsAttention(w: WithdrawalDto) {
  return w.status === "pending" || w.status === "on_hold" || w.status === "processing" || w.status === "failed" || (w.status === "transferred" && !!w.failureReason);
}

export function withdrawalRow(w: WithdrawalDto): WalletTransaction {
  const open = withdrawalNeedsAttention(w);
  const reason = w.holdReason || w.rejectReason || w.failureReason;
  return {
    id: `wd-${w.id}`,
    name: "Withdrawal",
    role: `Bank transfer · ${w.status === "transferred" && w.failureReason ? "Not delivered by your bank, update it in Stripe" : (WITHDRAWAL_STATUS[w.status] ?? w.status)}${reason ? ` · ${reason}` : ""}`,
    amount: -fromCents(w.amount),
    at: w.createdAt,
    status: open ? "pending" : "completed",
    muted: !open,
    withdrawalId: w.status === "pending" ? w.id : undefined,
    detail: { kind: "withdrawal", id: w.id },
  };
}

export function depositRow(d: DepositDto): WalletTransaction {
  const open = d.status === "payment_pending" || d.status === "pending_review";
  return {
    id: `dp-${d.id}`,
    name: "Marketing deposit",
    role: `Card · ${DEPOSIT_STATUS[d.status] ?? d.status}${d.rejectReason ? ` · ${d.rejectReason}` : ""}`,
    amount: fromCents(d.amount),
    at: d.createdAt,
    status: open ? "pending" : "completed",
    muted: !open,
    detail: { kind: "deposit", id: d.id },
  };
}

/* ------------------------------------------------------------------ */
/* Data hook */
/* ------------------------------------------------------------------ */

export interface OrgWalletData {
  wallet: WalletDto | null;
  /** Ledger entries + open withdrawal/deposit requests + requests that never moved money, newest first. */
  rows: WalletTransaction[];
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Loads the wallet, ledger, withdrawals and deposits of an organization.
 * Approved deposits and paid / restored withdrawals already appear in the ledger, so only open
 * requests (pending tab) and rejected / failed ones (never in the ledger) are added from their lists.
 */
export function useOrgWallet(orgId: string | null, opts: { limit?: number } = {}): OrgWalletData {
  const limit = opts.limit ?? 100;
  const [wallet, setWallet] = useState<WalletDto | null>(null);
  const [rows, setRows] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [w, labels, ledger, wds, dps] = await Promise.all([
          api.wallet.get(orgId),
          loadWalletTxLabels(),
          api.wallet.transactions(orgId, { limit }).catch(() => ({ data: [] as WalletTransactionDto[] })),
          api.withdrawals.list(orgId, { limit: 100 }).catch(() => ({ data: [] as WithdrawalDto[] })),
          api.deposits.list(orgId, { limit: 100 }).catch(() => ({ data: [] as DepositDto[] })),
        ]);
        if (cancelled) return;
        const titles = eventTitles(w);
        // deposits that were never credited to the marketing balance (so not in the ledger)
        const neverMoved = new Set(["rejected", "payment_failed"]);
        const list = [
          ...ledger.data.map((t) => txFromApi(t, labels, titles)),
          // reserve / restore / transfer of every withdrawal are ledger entries; open, failed and undelivered requests also get a row in Pending
          ...wds.data.filter(withdrawalNeedsAttention).map(withdrawalRow),
          ...dps.data.filter((x) => x.status === "payment_pending" || x.status === "pending_review" || neverMoved.has(x.status)).map(depositRow),
        ].sort((a, b) => b.at.localeCompare(a.at));
        setWallet(w);
        setRows(list);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Couldn't load your wallet");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orgId, limit, tick]);

  return { wallet, rows, loading: loading && !!orgId, error, reload };
}

/* ------------------------------------------------------------------ */
/* Stripe Express account: raw balance + payouts (owner only) */
/* ------------------------------------------------------------------ */

export const STRIPE_PAYOUT_STATUS: Record<StripePayoutDto["status"], string> = {
  paid: "Paid",
  pending: "Pending",
  in_transit: "In transit",
  canceled: "Canceled",
  failed: "Failed",
};

export interface StripePayoutsData {
  balance: StripeBalanceDto | null;
  payouts: StripePayoutDto[];
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  /** API error code/message when Stripe can't be read (STRIPE_NOT_CONNECTED, PAYMENTS_UNAVAILABLE…). */
  error: unknown;
  loadMore: () => Promise<void>;
}

/**
 * GET /organizations/:orgId/stripe/balance + /stripe/payouts (Stripe cursor paging).
 * `orgId` null = don't load (non-owners, no connected account).
 */
export function useStripePayouts(orgId: string | null, limit = 20): StripePayoutsData {
  const [state, setState] = useState<{ key: string | null; balance: StripeBalanceDto | null; payouts: StripePayoutDto[]; hasMore: boolean; error: unknown; done: boolean }>({
    key: null,
    balance: null,
    payouts: [],
    hasMore: false,
    error: null,
    done: false,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const key = orgId ? `${orgId}:${limit}` : null;

  useEffect(() => {
    if (!orgId || !key) return;
    let alive = true;
    Promise.all([api.organizations.stripeBalance(orgId).catch(() => null), api.organizations.stripePayouts(orgId, { limit })]).then(
      ([balance, list]) => alive && setState({ key, balance, payouts: list.data ?? [], hasMore: !!list.hasMore, error: null, done: true }),
      (error) => alive && setState({ key, balance: null, payouts: [], hasMore: false, error, done: true }),
    );
    return () => {
      alive = false;
    };
  }, [orgId, key, limit]);

  const fresh = state.key === key;
  const loadMore = async () => {
    if (!orgId || !fresh || !state.hasMore || loadingMore) return;
    const last = state.payouts[state.payouts.length - 1];
    setLoadingMore(true);
    try {
      const next = await api.organizations.stripePayouts(orgId, { limit, startingAfter: last?.id });
      setState((s) => (s.key === key ? { ...s, payouts: [...s.payouts, ...(next.data ?? [])], hasMore: !!next.hasMore } : s));
    } finally {
      setLoadingMore(false);
    }
  };

  return {
    balance: fresh ? state.balance : null,
    payouts: fresh ? state.payouts : [],
    hasMore: fresh && state.hasMore,
    loading: !!key && (!fresh || !state.done),
    loadingMore,
    error: fresh ? state.error : null,
    loadMore,
  };
}

/* ------------------------------------------------------------------ */
/* Helpers (ported from features/organizer/wallet/utils.ts + organizer/utils.ts) */
/* ------------------------------------------------------------------ */

/** "**** 9110": last 4 characters of an account number / IBAN. */
export function maskAccount(number: string) {
  const clean = number.replace(/\s+/g, "");
  return `**** ${clean.slice(-4)}`;
}

/** Keep only digits and a single decimal point with at most 2 decimals ("12.345" → "12.34"). */
export function sanitizeAmount(v: string) {
  const cleaned = v.replace(/[^0-9.]/g, "");
  const [whole = "", ...rest] = cleaned.split(".");
  if (rest.length === 0) return whole;
  return `${whole}.${rest.join("").slice(0, 2)}`;
}

/** Parse a "$150" / "150.50" style money input into a number (0 when invalid). */
export function parseMoney(v: string) {
  const n = parseFloat(v.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/** "+$5,125" / "-$5,125.50" */
export function signedAmount(amount: number) {
  const abs = Math.abs(amount);
  const txt = abs.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(abs) ? 0 : 2, maximumFractionDigits: 2 });
  return `${amount < 0 ? "-" : "+"}$${txt}`;
}

export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** "Today - 1:24 AM" / "Aug 29, 2026 - 9:10 PM" */
export function transactionTime(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const day = sameDay(d, new Date()) ? "Today" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return `${day} - ${time}`;
}
