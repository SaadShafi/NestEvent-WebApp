"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import type { Appearance } from "@stripe/stripe-js";
import { useState } from "react";
import { getStripe } from "@/lib/api/stripe";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/primitives";

/** Stripe Payment Element styled like the app (dark surfaces, orange accent, pill radius). */
const appearance: Appearance = {
  theme: "night",
  variables: {
    colorPrimary: "#ff6a00",
    colorBackground: "#1d1d1d",
    colorText: "#fcfcfc",
    colorTextSecondary: "#b9b9b9",
    colorTextPlaceholder: "#8d8d8d",
    colorDanger: "#ff5557",
    colorSuccess: "#3ddc84",
    borderRadius: "18px",
    spacingUnit: "4px",
    fontSizeBase: "15px",
  },
  rules: {
    ".Input": { border: "1px solid #2a2a2a", boxShadow: "none" },
    ".Input:focus": { border: "1px solid #ff6a00", boxShadow: "none" },
    ".Tab": { border: "1px solid #2a2a2a", backgroundColor: "#171717" },
    ".Tab--selected": { border: "1px solid #ff6a00" },
  },
};

/**
 * Card payment for an order created by POST /orders (requiresPayment). Confirms with Stripe
 * (redirecting only when the card needs it — 3-D Secure comes back to `returnUrl`), then calls `onConfirmed`.
 */
export function StripePaymentModal({
  open,
  onClose,
  clientSecret,
  publishableKey,
  amountLabel,
  returnUrl,
  onConfirmed,
}: {
  open: boolean;
  onClose: () => void;
  clientSecret: string;
  publishableKey: string;
  amountLabel: string;
  returnUrl: string;
  onConfirmed: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Payment" className="max-h-[92vh] max-w-[480px] overflow-y-auto">
      <Elements key={clientSecret} stripe={getStripe(publishableKey)} options={{ clientSecret, appearance }}>
        <PayForm amountLabel={amountLabel} returnUrl={returnUrl} onConfirmed={onConfirmed} />
      </Elements>
    </Modal>
  );
}

function PayForm({ amountLabel, returnUrl, onConfirmed }: { amountLabel: string; returnUrl: string; onConfirmed: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const pay = async () => {
    if (!stripe || !elements) return;
    setBusy(true);
    setError(undefined);
    const res = await stripe.confirmPayment({ elements, redirect: "if_required", confirmParams: { return_url: returnUrl } });
    if (res.error) {
      setError(res.error.message ?? "Your payment could not be completed.");
      setBusy(false);
      return;
    }
    onConfirmed();
  };

  return (
    <div className="flex flex-col gap-5">
      <PaymentElement options={{ layout: "tabs" }} onReady={() => setReady(true)} />
      {error && <p className="text-sm text-danger">{error}</p>}
      <Button block size="lg" onClick={pay} loading={busy} disabled={!stripe || !elements || !ready}>
        Pay {amountLabel}
      </Button>
      <p className="text-center text-xs text-dim">Payments are processed securely by Stripe.</p>
    </div>
  );
}
