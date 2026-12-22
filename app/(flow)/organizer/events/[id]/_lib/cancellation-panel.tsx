"use client";

import { useState } from "react";
import { api, errorMessage, fromCents } from "@/lib/api";
import type { CancellationItemDto, CancellationItemStatus, CancellationStatusDto } from "@/lib/api/types";
import { money } from "@/lib/data";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Modal, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useLoad } from "./event-ops";
import { StatusPill } from "./ops-ui";

type Method = "cash" | "card" | "bank_transfer" | "other";
const METHODS: { value: Method; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "other", label: "Other" },
];

const STATUS: Record<CancellationItemStatus, { label: string; tone: "success" | "danger" | "neutral" | "primary" }> = {
  pending: { label: "Refund pending", tone: "primary" },
  succeeded: { label: "Refunded", tone: "success" },
  failed: { label: "Refund failed", tone: "danger" },
  repayment_required: { label: "Repay guest", tone: "danger" },
  repaid: { label: "Repaid", tone: "success" },
  skipped: { label: "Nothing to refund", tone: "neutral" },
};

const COUNTS: { key: CancellationItemStatus; label: string }[] = [
  { key: "succeeded", label: "Refunded" },
  { key: "pending", label: "Pending" },
  { key: "failed", label: "Failed" },
  { key: "repayment_required", label: "Door repayments due" },
  { key: "repaid", label: "Repaid" },
];

/**
 * Settlement of a cancelled event (GET /events/:id/cancellation-status): refund progress, failed refunds
 * (POST …/cancellation/retry) and door orders the organizer repays themselves (POST …/cancellation/items/:itemId/repayment).
 */
export function CancellationPanel({ eventId }: { eventId: string }) {
  const toast = useToast();
  const res = useLoad<CancellationStatusDto>(eventId, () => api.events.cancellationStatus(eventId));
  const [busy, setBusy] = useState(false);
  const [repay, setRepay] = useState<CancellationItemDto | null>(null);
  const st = res.data;

  if (res.loading) {
    return (
      <div className="flex justify-center py-6">
        <Spinner />
      </div>
    );
  }
  if (!st) {
    return res.error ? (
      <p className="rounded-[20px] bg-surface-2 px-5 py-3 text-sm text-dim">
        Couldn&apos;t load the refund status: {errorMessage(res.error)}{" "}
        <button type="button" onClick={res.reload} className="font-medium text-accent hover:underline">
          Try again
        </button>
      </p>
    ) : null;
  }
  if (st.status === "none" || st.total === 0) return null;

  const failed = st.counts.failed ?? 0;

  const retry = async () => {
    setBusy(true);
    try {
      const next = await api.events.retryCancellation(eventId);
      res.setData(() => next);
      toast((next.counts.failed ?? 0) > 0 ? `${next.counts.failed} refund${next.counts.failed === 1 ? "" : "s"} still failing` : "Refunds retried", (next.counts.failed ?? 0) > 0 ? "error" : "success");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-[28px] bg-surface-2 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex flex-col">
          <h2 className="text-[18px] font-semibold text-text">Cancellation refunds</h2>
          <span className="text-sm text-dim">
            {st.status === "settled"
              ? `Settled${st.settledAt ? ` ${new Date(st.settledAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ""} · ${st.total} order${st.total === 1 ? "" : "s"}`
              : `In progress · ${st.total} order${st.total === 1 ? "" : "s"}`}
          </span>
        </span>
        {failed > 0 && (
          <Button size="sm" variant="white" loading={busy} onClick={() => void retry()}>
            Retry failed refunds
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {COUNTS.map((c) => (
          <div key={c.key} className="flex flex-col rounded-[16px] bg-surface px-3 py-2">
            <span className="text-[18px] font-semibold text-text">{st.counts[c.key] ?? 0}</span>
            <span className="text-[11px] text-dim">{c.label}</span>
          </div>
        ))}
      </div>

      {st.items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {st.items.map((it) => {
            const s = STATUS[it.status] ?? { label: it.status, tone: "neutral" as const };
            return (
              <li key={it.id} className="flex flex-wrap items-center gap-3 rounded-[20px] bg-surface px-4 py-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-medium text-text">
                    {it.orderNumber ? (it.orderNumber.startsWith("#") ? it.orderNumber : `#${it.orderNumber}`) : "Order"} · {money(fromCents(it.amount))}
                  </span>
                  <span className="truncate text-xs text-dim">
                    {it.kind === "door_repayment" ? "Door sale: repay the guest yourself" : it.kind === "refund" ? "Card refund" : "Free registration"}
                    {it.lastError ? ` · ${it.lastError}` : ""}
                    {it.attempts > 1 ? ` · ${it.attempts} attempts` : ""}
                  </span>
                </span>
                <StatusPill label={s.label} tone={s.tone} />
                {it.kind === "door_repayment" && it.status === "repayment_required" && (
                  <Button size="sm" variant="white" onClick={() => setRepay(it)}>
                    Record repayment
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <RepaymentModal
        eventId={eventId}
        item={repay}
        onClose={() => setRepay(null)}
        onDone={() => {
          setRepay(null);
          res.reload();
        }}
      />
    </section>
  );
}

function RepaymentModal({ eventId, item, onClose, onDone }: { eventId: string; item: CancellationItemDto | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [method, setMethod] = useState<Method>("cash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const close = () => {
    onClose();
    setMethod("cash");
    setReference("");
    setNote("");
  };

  const submit = async () => {
    if (!item) return;
    setBusy(true);
    try {
      await api.events.recordRepayment(eventId, item.id, { method, reference: reference.trim() || undefined, note: note.trim() || undefined });
      toast("Repayment recorded", "success");
      setReference("");
      setNote("");
      onDone();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!item} onClose={close} title="Record repayment">
      {item && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">
            Confirm you paid back <span className="font-semibold text-text">{money(fromCents(item.amount))}</span> for door order{" "}
            {item.orderNumber ?? item.orderId}.
          </p>
          <Field label="Paid back with">
            <Select value={method} onChange={(e) => setMethod(e.target.value as Method)} options={METHODS} />
          </Field>
          <Field label="Reference" hint="Optional: receipt or transfer reference">
            <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={200} />
          </Field>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} max={500} placeholder="Note (optional)" />
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button onClick={() => void submit()} loading={busy}>
              Record repayment
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
