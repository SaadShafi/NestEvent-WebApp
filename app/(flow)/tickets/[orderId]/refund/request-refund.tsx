"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { orderFromApi } from "@/lib/api/mappers";
import { useNest } from "@/lib/store";
import { orderNumber } from "@/lib/utils";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/form";
import { IconCheck, IconWarn } from "@/components/ui/icons";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { canRequestRefund, loadOrder } from "../order-tickets";
import {
  DetailRow,
  RadioRow,
  RefundEventCard,
  REFUND_REASON_API,
  REFUND_REASONS,
  refundFromOrder,
  refundNote,
  RequestDetails,
  type RefundView,
} from "./refund-ui";

type Step = "request" | "review" | "sent";

/** Request Refund → Review Request → Refund Request Sent. */
export function RequestRefund({ orderId }: { orderId: string }) {
  const toast = useToast();
  const order = useNest((s) => s.orders.find((o) => o.id === orderId));
  const event = useNest((s) => (order ? s.events.find((e) => e.id === order.eventId) : undefined));

  const [step, setStep] = useState<Step>("request");
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState<RefundView | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [load, setLoad] = useState<{ done: boolean; error?: string }>({ done: false });

  // the order's current status decides whether a refund can still be requested
  useEffect(() => {
    let off = false;
    loadOrder(orderId).then(
      () => !off && setLoad({ done: true }),
      (e) => !off && setLoad({ done: true, error: errorMessage(e) }),
    );
    return () => {
      off = true;
    };
  }, [orderId]);

  if (!order || !event || !load.done) {
    return (
      <FlowPage title="Request Refund" backHref="/tickets" width="md">
        {!load.done ? (
          <div className="grid place-items-center py-24">
            <Spinner />
          </div>
        ) : (
          <EmptyState title="Order not found" sub={load.error} action={<Button href="/tickets">My Tickets</Button>} />
        )}
      </FlowPage>
    );
  }

  const existing = ["refund_requested", "refunded", "partially_refunded", "refund_declined"].includes(order.status ?? "");

  // A request already exists (and we didn't just send it) → show its status instead.
  if (existing && !sent) {
    return (
      <FlowPage title="Request Refund" backHref={`/tickets/${order.id}`} width="md">
        <EmptyState
          title="Refund already requested"
          sub="You've already asked for a refund on this order."
          action={<Button href={`/tickets/${order.id}/refund/status`}>View Request Status</Button>}
        />
      </FlowPage>
    );
  }

  // only paid purchases can be refunded (RSVPs, free, complimentary and door tickets can't)
  if (!sent && !canRequestRefund(order)) {
    return (
      <FlowPage title="Request Refund" backHref={`/tickets/${order.id}`} width="md">
        <EmptyState
          title="Refund not available"
          sub="Only paid ticket orders can be refunded."
          action={<Button href={`/tickets/${order.id}`}>Back to Tickets</Button>}
        />
      </FlowPage>
    );
  }

  const submit = async () => {
    setSubmitting(true);
    try {
      const dto = await api.orders.requestRefund(order.id, REFUND_REASON_API[reason] ?? "other", refundNote(reason, details));
      useNest.getState().upsertOrders([orderFromApi(dto)]);
      setSent(refundFromOrder(dto) ?? { status: "pending", reason, details: details.trim() || undefined });
      setStep("sent");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSubmitting(false);
    }
  };

  const number = order.orderNumber ?? orderNumber(order.id);
  const isOther = reason === REFUND_REASONS[REFUND_REASONS.length - 1];
  const reasonErr = !reason ? "Choose a reason" : isOther && !details.trim() ? "Tell us why you're requesting a refund" : "";

  if (step === "sent" && sent) {
    return (
      <FlowPage title="Refund Request Sent" backHref="/tickets" width="md" asideClassName="md:w-auto">
        <div className="flex flex-col gap-7">
          <div className="flex flex-col items-center gap-4 text-center">
            <span className="grid h-[110px] w-[110px] place-items-center rounded-full border border-[#62b22f]/50 p-2">
              <span className="grid h-full w-full place-items-center rounded-full bg-[#62b22f] text-white">
                <IconCheck size={44} />
              </span>
            </span>
            <h2 className="text-[26px] font-semibold text-text">Refund Request Sent</h2>
            <p className="max-w-[420px] text-sm text-muted">Your refund request has been submitted to the organizer.</p>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-[17px] font-semibold text-text">Request Details</h3>
            <RequestDetails order={order} refund={sent} number={number} />
          </div>
          <p className="flex items-start gap-3 rounded-[20px] bg-surface-2 px-5 py-4 text-sm text-muted">
            <IconWarn size={18} className="mt-0.5 shrink-0 text-accent" />
            We&apos;ll notify you once your refund request is approved or declined.
          </p>
          <Button variant="white" block size="lg" href="/tickets">
            Back to My Tickets
          </Button>
        </div>
      </FlowPage>
    );
  }

  if (step === "review") {
    return (
      <FlowPage title="Review Request" width="md">
        <div className="flex flex-col gap-7">
          <RefundEventCard event={event} order={order} />
          <div className="flex flex-col gap-3">
            <h3 className="text-[17px] font-semibold text-text">Refund Request Details</h3>
            <div className="flex flex-col divide-y divide-border rounded-[24px] bg-surface-2 px-6 py-2">
              <DetailRow k="Order ID" v={number} />
              <DetailRow k="Reason" v={reason} />
              <DetailRow k="Additional Details" v={details.trim() || "—"} />
            </div>
          </div>
          <p className="flex items-start gap-3 rounded-[20px] bg-surface-2 px-5 py-4 text-sm text-muted">
            <IconWarn size={18} className="mt-0.5 shrink-0 text-accent" />
            The organizer will review your request. Refunds follow the organizer&apos;s refund policy and approved amounts go back to your original payment method.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="ghost" size="lg" onClick={() => setStep("request")}>
              Edit Request
            </Button>
            <Button variant="white" size="lg" loading={submitting} onClick={submit}>
              Submit Refund Request
            </Button>
          </div>
        </div>
      </FlowPage>
    );
  }

  return (
    <FlowPage title="Request Refund" backHref={`/tickets/${order.id}`} width="md">
      <div className="flex flex-col gap-7">
        <RefundEventCard event={event} order={order} />
        <Field label="Why are you requesting a refund?" error={tried && !reason ? reasonErr : undefined}>
          <div className="flex flex-col gap-3" role="radiogroup">
            {REFUND_REASONS.map((r) => (
              <RadioRow key={r} checked={reason === r} onClick={() => setReason(r)}>
                {r}
              </RadioRow>
            ))}
          </div>
        </Field>
        <Field label="Additional Details" error={tried && reason && reasonErr ? reasonErr : undefined}>
          <Textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Tell us more about your request..." max={250} />
        </Field>
        <Button
          variant="white"
          block
          size="lg"
          onClick={() => {
            setTried(true);
            if (!reasonErr) setStep("review");
          }}
        >
          Continue
        </Button>
      </div>
    </FlowPage>
  );
}
