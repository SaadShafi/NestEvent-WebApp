"use client";

import { useState } from "react";
import { useNest } from "@/lib/store";
import type { GuestRefund } from "@/lib/types";
import { orderNumber } from "@/lib/utils";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/form";
import { IconCheck, IconWarn } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/primitives";
import { DetailRow, RadioRow, RefundEventCard, REFUND_REASONS, RequestDetails } from "./refund-ui";

type Step = "request" | "review" | "sent";

/** Request Refund → Review Request → Refund Request Sent. */
export function RequestRefund({ orderId }: { orderId: string }) {
  const order = useNest((s) => s.orders.find((o) => o.id === orderId));
  const event = useNest((s) => (order ? s.events.find((e) => e.id === order.eventId) : undefined));
  const existing = useNest((s) => s.refundRequests.find((r) => r.orderId === orderId));
  const requestRefund = useNest((s) => s.requestRefund);

  const [step, setStep] = useState<Step>("request");
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState<GuestRefund | null>(null);

  if (!order || !event) {
    return (
      <FlowPage title="Request Refund" backHref="/tickets" width="md">
        <EmptyState title="Order not found" action={<Button href="/tickets">My Tickets</Button>} />
      </FlowPage>
    );
  }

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
            <RequestDetails order={order} refund={sent} number={orderNumber(order.id)} />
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
              <DetailRow k="Order ID" v={orderNumber(order.id)} />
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
            <Button
              variant="white"
              size="lg"
              onClick={() => {
                setSent(requestRefund({ orderId: order.id, eventId: event.id, reason, details: details.trim() }));
                setStep("sent");
              }}
            >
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
