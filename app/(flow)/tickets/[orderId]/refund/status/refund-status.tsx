"use client";

import { useEffect, useState } from "react";
import { errorMessage } from "@/lib/api";
import type { OrderDto } from "@/lib/api/types";
import { money } from "@/lib/data";
import { useNest } from "@/lib/store";
import { orderNumber } from "@/lib/utils";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { IconWarn } from "@/components/ui/icons";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { loadOrder } from "../../order-tickets";
import { RefundEventCard, refundFromOrder, RequestDetails } from "../refund-ui";

const NOTE = {
  pending: "Your request is under review. We'll notify you once the organizer approves or declines it.",
  refunded: "Your refund was approved. The amount will be returned to your original payment method within 5–10 business days.",
  declined: "The organizer declined this refund request. Your tickets are still valid for entry.",
};

/** "Request Status" — reachable from the ticket order. Status comes from GET /orders/:id (status + refund). */
export function RefundStatusView({ orderId }: { orderId: string }) {
  const order = useNest((s) => s.orders.find((o) => o.id === orderId));
  const event = useNest((s) => (order ? s.events.find((e) => e.id === order.eventId) : undefined));
  const [state, setState] = useState<{ done: boolean; dto?: OrderDto; error?: string }>({ done: false });

  useEffect(() => {
    let off = false;
    loadOrder(orderId).then(
      (dto) => !off && setState({ done: true, dto }),
      (e) => !off && setState({ done: true, error: errorMessage(e) }),
    );
    return () => {
      off = true;
    };
  }, [orderId]);

  const refund = state.dto ? refundFromOrder(state.dto) : null;

  if (!state.done) {
    return (
      <FlowPage title="Request Status" backHref={`/tickets/${orderId}`} width="md">
        <div className="grid place-items-center py-24">
          <Spinner />
        </div>
      </FlowPage>
    );
  }

  if (!order || !event || !refund) {
    return (
      <FlowPage title="Request Status" backHref={order ? `/tickets/${order.id}` : "/tickets"} width="md">
        <EmptyState
          title={state.error && !order ? "Order not found" : "No refund request"}
          sub={state.error && !order ? state.error : "You haven't requested a refund for this order."}
          action={<Button href={order ? `/tickets/${order.id}/refund` : "/tickets"}>{order ? "Request Refund" : "My Tickets"}</Button>}
        />
      </FlowPage>
    );
  }

  const partial = state.dto?.status === "partially_refunded" && refund.refundedAmount != null;
  return (
    <FlowPage title="Request Status" backHref={`/tickets/${order.id}`} width="md">
      <div className="flex flex-col gap-7">
        <RefundEventCard event={event} order={order} />
        <div className="flex flex-col gap-3">
          <h3 className="text-[17px] font-semibold text-text">Request Details</h3>
          <RequestDetails order={order} refund={refund} number={order.orderNumber ?? orderNumber(order.id)} />
        </div>
        <p className="flex items-start gap-3 rounded-[20px] bg-surface-2 px-5 py-4 text-sm text-muted">
          <IconWarn size={18} className="mt-0.5 shrink-0 text-accent" />
          {partial
            ? `Part of your order (${money(refund.refundedAmount!)}) was refunded to your original payment method. Your remaining tickets are still valid for entry.`
            : NOTE[refund.status]}
        </p>
        <Button variant="white" block size="lg" href="/tickets">
          Back to My Tickets
        </Button>
      </div>
    </FlowPage>
  );
}
