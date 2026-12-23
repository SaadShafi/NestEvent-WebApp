"use client";

import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { api } from "./index";

const cache = new Map<string, Promise<Stripe | null>>();

/** Stripe.js for a publishable key (from POST /orders, or GET /payments/config). */
export function getStripe(publishableKey: string) {
  if (!cache.has(publishableKey)) cache.set(publishableKey, loadStripe(publishableKey));
  return cache.get(publishableKey)!;
}

let configKey: Promise<string | null> | null = null;
/** Publishable key from GET /payments/config; null when card payments are not enabled on the server. */
export function paymentsPublishableKey() {
  if (!configKey) {
    configKey = api.payments
      .config()
      .then((c) => (c.enabled && c.publishableKey ? c.publishableKey : null))
      .catch(() => null);
  }
  return configKey;
}

/** Poll GET /orders/:id until the Stripe webhook marks it paid (every 1.5 s, up to ~60 s). */
export async function waitForPaid(orderId: string, timeoutMs = 60_000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const o = await api.orders.get(orderId);
    if (o.status === "paid") return o;
    if (o.status === "expired" || o.status === "cancelled") throw new Error("This order expired before payment went through.");
    if (o.status === "refunded") throw new Error("Your payment could not be completed and was refunded.");
    if (Date.now() > until) throw new Error("Payment is still processing. Your tickets will appear in My Tickets once it completes.");
    await new Promise((r) => setTimeout(r, 1500));
  }
}
