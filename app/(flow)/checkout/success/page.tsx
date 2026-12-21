"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { SuccessScreen } from "@/components/shell/success-screen";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api";
import { orderFromApi } from "@/lib/api/mappers";
import { waitForPaid } from "@/lib/api/stripe";
import type { OrderDto } from "@/lib/api/types";
import { useNest } from "@/lib/store";

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-bg text-dim">Loading…</div>}>
      <Inner />
    </Suspense>
  );
}

const DONE = new Set(["paid", "refund_requested", "refund_declined", "partially_refunded", "refunded"]);

function Inner() {
  const params = useSearchParams();
  const orderId = params.get("order");
  // Stripe sends the buyer back here after a redirect-based confirmation (3-D Secure, wallets)
  const redirectStatus = params.get("redirect_status");
  const [state, setState] = useState<{ order?: OrderDto; error?: string }>({});

  useEffect(() => {
    if (!orderId || redirectStatus === "failed") return;
    let off = false;
    (async () => {
      try {
        let o = await api.orders.get(orderId);
        // the Stripe webhook marks the order paid; poll until it does
        if (o.status === "pending") o = await waitForPaid(orderId);
        if (off) return;
        if (!DONE.has(o.status)) throw new Error("This order expired before payment went through.");
        const st = useNest.getState();
        st.upsertOrders([orderFromApi(o)]);
        if (st.cart?.eventId === o.eventId) st.clearCart();
        setState({ order: o });
      } catch (e) {
        if (!off) setState({ error: errorMessage(e) });
      }
    })();
    return () => {
      off = true;
    };
  }, [orderId, redirectStatus]);

  const failed = redirectStatus === "failed" ? "Your payment was not completed. You can try again from your cart." : state.error;
  if (!orderId || failed) {
    return (
      <FlowPage title="Checkout" backHref="/checkout" width="md">
        <EmptyState
          title={orderId ? "Payment not completed" : "Order not found"}
          sub={failed}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Button variant="white" href="/tickets">
                My Tickets
              </Button>
              <Button href="/checkout">Back to Checkout</Button>
            </div>
          }
        />
      </FlowPage>
    );
  }

  const order = state.order;
  if (!order) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg text-dim">
        <Spinner />
        <p className="text-sm">Confirming your order…</p>
      </div>
    );
  }

  // "View Ticket" opens the purchased ticket itself (first ticket of the order).
  const firstTicket = order.tickets?.[0];
  const ticketHref = firstTicket ? `/tickets/${order.id}/${firstTicket.id}` : `/tickets/${order.id}`;
  return (
    <SuccessScreen
      title={
        <>
          Checkout
          <br />
          Successfully
        </>
      }
      // organizer's custom Confirmation Message, shown instead of the default line
      sub={order.confirmationMessage || "Enjoy Events picked based on your interests and location"}
      actions={
        <>
          <Button variant="white" href="/dashboard">
            Back to Home
          </Button>
          <Button href={ticketHref}>View Ticket</Button>
        </>
      }
    />
  );
}
