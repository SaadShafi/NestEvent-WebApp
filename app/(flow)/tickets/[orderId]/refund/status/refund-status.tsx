"use client";

import { useNest } from "@/lib/store";
import { orderNumber } from "@/lib/utils";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { IconWarn } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/primitives";
import { RefundEventCard, RequestDetails } from "../refund-ui";

const NOTE = {
  pending: "Your request is under review. We'll notify you once the organizer approves or declines it.",
  refunded: "Your refund was approved. The amount will be returned to your original payment method within 5–10 business days.",
  declined: "The organizer declined this refund request. Your tickets are still valid for entry.",
};

/** "Request Status" — reachable from the ticket order. */
export function RefundStatusView({ orderId }: { orderId: string }) {
  const order = useNest((s) => s.orders.find((o) => o.id === orderId));
  const event = useNest((s) => (order ? s.events.find((e) => e.id === order.eventId) : undefined));
  const refund = useNest((s) => s.refundRequests.find((r) => r.orderId === orderId));

  if (!order || !event || !refund) {
    return (
      <FlowPage title="Request Status" backHref={order ? `/tickets/${order.id}` : "/tickets"} width="md">
        <EmptyState
          title="No refund request"
          sub="You haven't requested a refund for this order."
          action={<Button href={order ? `/tickets/${order.id}/refund` : "/tickets"}>{order ? "Request Refund" : "My Tickets"}</Button>}
        />
      </FlowPage>
    );
  }

  return (
    <FlowPage title="Request Status" backHref={`/tickets/${order.id}`} width="md">
      <div className="flex flex-col gap-7">
        <RefundEventCard event={event} order={order} />
        <div className="flex flex-col gap-3">
          <h3 className="text-[17px] font-semibold text-text">Request Details</h3>
          <RequestDetails order={order} refund={refund} number={orderNumber(order.id)} />
        </div>
        <p className="flex items-start gap-3 rounded-[20px] bg-surface-2 px-5 py-4 text-sm text-muted">
          <IconWarn size={18} className="mt-0.5 shrink-0 text-accent" />
          {NOTE[refund.status]}
        </p>
        <Button variant="white" block size="lg" href="/tickets">
          Back to My Tickets
        </Button>
      </div>
    </FlowPage>
  );
}
