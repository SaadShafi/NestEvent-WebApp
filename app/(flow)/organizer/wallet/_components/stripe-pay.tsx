"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { useState } from "react";
import { getStripe } from "@/lib/api/stripe";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

/**
 * Stripe Payment Element in a modal for a PaymentIntent created by the API (marketing deposit, boost by card).
 * The API credits the payment from the Stripe webhook; this only confirms the card.
 */
export function StripePayModal({
  open,
  title = "Pay by card",
  clientSecret,
  publishableKey,
  amountLabel,
  returnPath,
  onPaid,
  onClose,
}: {
  open: boolean;
  title?: string;
  clientSecret: string | null;
  publishableKey: string | null;
  amountLabel: string;
  /** Where Stripe sends the browser back after a redirect-based method (3-D Secure etc.). */
  returnPath: string;
  onPaid: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open && !!clientSecret && !!publishableKey} onClose={onClose} title={title}>
      {clientSecret && publishableKey && (
        <Elements
          stripe={getStripe(publishableKey)}
          options={{
            clientSecret,
            appearance: { theme: "night", variables: { colorPrimary: "#ff6a00", borderRadius: "14px" } },
          }}
        >
          <PayForm amountLabel={amountLabel} returnPath={returnPath} onPaid={onPaid} />
        </Elements>
      )}
    </Modal>
  );
}

function PayForm({ amountLabel, returnPath, onPaid }: { amountLabel: string; returnPath: string; onPaid: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const pay = async () => {
    if (!stripe || !elements) return;
    setBusy(true);
    const { error } = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
      confirmParams: { return_url: `${window.location.origin}${returnPath}` },
    });
    setBusy(false);
    if (error) toast(error.message ?? "Your card couldn't be charged", "error");
    else onPaid();
  };

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void pay();
      }}
    >
      <PaymentElement />
      <Button type="submit" variant="white" size="lg" block loading={busy} disabled={!stripe}>
        Pay {amountLabel}
      </Button>
    </form>
  );
}
