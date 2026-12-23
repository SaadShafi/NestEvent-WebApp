import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@stripe/stripe-js", () => ({ loadStripe: vi.fn() }));
// lib/api/stripe.ts imports "./index" and wallet-store imports "./api": both are lib/api/index.ts
vi.mock("./api", () => ({ api: { orders: { get: (id: string) => get(id) }, payments: { config: vi.fn() } }, fromCents: (c: number) => c / 100 }));
vi.mock("./store", () => ({ useNest: { getState: () => ({}) } }));

const { withdrawalNeedsAttention, withdrawalRow, depositRow } = await import("./wallet-store");
const { waitForPaid } = await import("./api/stripe");

const wd = (status: string, extra: Record<string, unknown> = {}) =>
  ({ id: "w1", amount: 5000, status, history: [], createdAt: "2026-12-23T10:00:00.000Z", ...extra }) as never;

describe("Stripe webhook results in the organizer wallet", () => {
  it("open, failed and undelivered withdrawals need attention; paid / rejected / delivered ones do not", () => {
    for (const s of ["pending", "on_hold", "processing", "failed"]) expect(withdrawalNeedsAttention(wd(s))).toBe(true);
    expect(withdrawalNeedsAttention(wd("transferred", { failureReason: "Bank payout failed (account_closed)" }))).toBe(true);
    for (const s of ["transferred", "paid", "rejected", "cancelled"]) expect(withdrawalNeedsAttention(wd(s))).toBe(false);
  });

  it("payout.failed: the row is pending and tells the organizer to update the bank in Stripe", () => {
    const row = withdrawalRow(wd("transferred", { failureReason: "Bank payout failed (account_closed): closed" }));
    expect(row.status).toBe("pending");
    expect(row.role).toContain("Not delivered by your bank");
    expect(row.role).toContain("account_closed");
    expect(row.amount).toBe(-50);
  });

  it("a failed transfer shows its reason", () => {
    const row = withdrawalRow(wd("failed", { failureReason: "transfer_failed" }));
    expect(row.status).toBe("pending");
    expect(row.role).toMatch(/Failed · transfer_failed/);
  });

  it("deposits: payment_pending/pending_review are open, payment_failed is greyed out", () => {
    const d = (status: string) => ({ id: "d1", amount: 5000, status, createdAt: "2026-12-23T10:00:00.000Z" }) as never;
    expect(depositRow(d("payment_pending")).status).toBe("pending");
    expect(depositRow(d("pending_review")).status).toBe("pending");
    expect(depositRow(d("payment_failed")).muted).toBe(true);
  });
});

describe("checkout: waiting for the payment_intent.succeeded webhook", () => {
  beforeEach(() => get.mockReset());

  it("resolves once the webhook marks the order paid", async () => {
    get.mockResolvedValueOnce({ id: "o1", status: "pending" }).mockResolvedValueOnce({ id: "o1", status: "paid" });
    vi.useFakeTimers();
    const p = waitForPaid("o1");
    await vi.advanceTimersByTimeAsync(1600);
    await expect(p).resolves.toMatchObject({ status: "paid" });
    vi.useRealTimers();
  });

  it("rejects when the webhook expired / cancelled / refunded the order", async () => {
    get.mockResolvedValue({ id: "o1", status: "expired" });
    await expect(waitForPaid("o1")).rejects.toThrow(/expired/);
    get.mockResolvedValue({ id: "o1", status: "cancelled" });
    await expect(waitForPaid("o1")).rejects.toThrow(/expired/);
    get.mockResolvedValue({ id: "o1", status: "refunded" });
    await expect(waitForPaid("o1")).rejects.toThrow(/refunded/);
  });

  it("times out with a processing message instead of claiming success", async () => {
    get.mockResolvedValue({ id: "o1", status: "pending" });
    await expect(waitForPaid("o1", 0)).rejects.toThrow(/still processing/);
  });
});
