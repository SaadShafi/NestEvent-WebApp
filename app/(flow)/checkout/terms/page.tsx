"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { api, ApiError, isApiError, newIdempotencyKey } from "@/lib/api";
import { orderFromApi } from "@/lib/api/mappers";
import { paymentsPublishableKey } from "@/lib/api/stripe";
import type { CreateOrderInput } from "@/lib/api/types";
import { rememberNext } from "@/lib/auth-next";
import { answersToApi, CART_ERRORS, checkoutErrorMessage, isPromoError, useApiEvent, useQuote } from "@/lib/checkout";
import { money } from "@/lib/data";
import { nextAuthStep } from "@/app/auth/_components/auth-flow";
import { getEventAccess, getTrackingRef } from "@/lib/event-access";
import { useNest } from "@/lib/store";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { CheckoutSteps } from "@/components/ui/checkout-steps";
import { Checkbox } from "@/components/ui/form";
import { EmptyState, Spinner } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { StripePaymentModal } from "../_components/stripe-payment";

const TERMS = [
  { title: "1. Ticket Use", text: "Tickets are valid only for the selected event, date, and time." },
  {
    title: "2. Refunds",
    text: "All ticket sales are final unless the event is cancelled or the organizer approves a refund request made from My Tickets.",
  },
  { title: "3. Event Changes", text: "The organizer may update event details, including schedule, venue, or lineup." },
];

/** Figma "Terms of Service": event terms shown before the purchase is completed. */
export default function TermsPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-bg text-dim">Loading…</div>}>
      <Terms />
    </Suspense>
  );
}

type PayState = { orderId: string; clientSecret: string; publishableKey: string; total: number };
const METHODS = new Set(["card", "apple_pay", "google_pay"]);

function Terms() {
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const promo = params.get("promo") ?? undefined;
  const methodParam = params.get("method") ?? "card";
  const method = (METHODS.has(methodParam) ? methodParam : "card") as NonNullable<CreateOrderInput["paymentMethod"]>;
  const cart = useNest((s) => s.cart);
  const user = useNest((s) => s.user);
  const { event, reload } = useApiEvent(cart?.eventId);
  const addresses = useNest((s) => s.addresses);
  const { quote, error: quoteError, refresh } = useQuote(cart?.eventId, cart?.lines ?? [], promo, !!user);
  const [placing, setPlacing] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const [pay, setPay] = useState<PayState | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  // one Idempotency-Key per purchase attempt, reused only when retrying it after a network error
  const keyRef = useRef<string | null>(null);

  if (!cart || !cart.lines.length) {
    return (
      <FlowPage title="Terms Of Service" backHref="/dashboard" width="md" asideClassName="md:w-auto">
        <EmptyState title="Your cart is empty" action={<Button href="/dashboard">Explore events</Button>} />
      </FlowPage>
    );
  }
  if (!event) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg text-dim">
        <Spinner />
      </div>
    );
  }

  const address = addresses.find((a) => a.isDefault) ?? addresses[0];
  const hasQuestions = (event.questions ?? []).length > 0;
  const termsVersion = quote?.termsVersion ?? event.terms?.version;
  const needsTerms = termsVersion != null;
  const self = `/checkout/terms?${params.toString()}`;

  const handleError = (e: unknown) => {
    const msg = checkoutErrorMessage(e);
    if (isApiError(e, "TERMS_VERSION_CHANGED")) {
      setAccepted(false);
      setTermsError(true);
      reload();
      refresh();
      toast(msg, "error");
    } else if (isApiError(e, "IDENTITY_NOT_VERIFIED")) {
      toast(msg, "error");
      rememberNext(self);
      void nextAuthStep().then((to) => router.push(to));
    } else if (isApiError(e, "EVENT_PASSWORD_REQUIRED")) {
      toast(msg, "error");
      router.push(`/events/${event.id}`);
    } else if (isApiError(e, "ANSWERS_REQUIRED")) {
      toast(msg, "error");
      router.push(`/events/${event.id}/checkout/information`);
    } else if (e instanceof ApiError && CART_ERRORS.has(e.code)) {
      toast(msg, "error");
      router.push(`/events/${event.id}/checkout`);
    } else if (isPromoError(e)) {
      toast(promo ? `${promo}: ${msg}` : msg, "error");
      router.push("/checkout");
    } else if (isApiError(e, "UNAUTHORIZED") || (e instanceof ApiError && e.status === 401)) {
      rememberNext(self);
      router.push("/auth/sign-in");
    } else {
      toast(msg, "error");
    }
  };

  const complete = async () => {
    if (!address) {
      toast("Add your billing details to continue", "error");
      router.push("/checkout/address");
      return;
    }
    if (needsTerms && !accepted) {
      setTermsError(true);
      toast("Accept the event terms to continue", "error");
      return;
    }
    if (quoteError && !isPromoError(quoteError)) return handleError(quoteError);
    // the order for this attempt already exists and is waiting for the card
    if (pay) return setPayOpen(true);

    const phone = address.phone ? `${address.dialCode}${address.phone.replace(/\D/g, "")}` : undefined;
    const body: CreateOrderInput = {
      eventId: event.id,
      lines: cart.lines.map((l) => ({ ticketTypeId: l.ticketTypeId, qty: l.qty })),
      promoCode: promo,
      trackingRef: getTrackingRef(event.id),
      contact: { email: user?.email || undefined, phone },
      deliveryAddress: {
        fullName: address.fullName,
        phone,
        country: address.country,
        city: address.city,
        address: address.location?.address || undefined,
        zipcode: address.zipcode || undefined,
        label: address.label,
      },
      paymentMethod: method,
      acceptedTermsVersion: needsTerms ? termsVersion : undefined,
      answers: answersToApi(event.questions, cart.answers),
    };
    keyRef.current ??= newIdempotencyKey();
    setPlacing(true);
    try {
      const res = await api.orders.create(body, { idempotencyKey: keyRef.current, access: getEventAccess(event.id) });
      useNest.getState().upsertOrders([orderFromApi(res.order)]);
      if (!res.requiresPayment) {
        // free order: already paid
        router.push(`/checkout/success?order=${res.order.id}`);
        return;
      }
      const publishableKey = res.publishableKey || (await paymentsPublishableKey());
      if (!res.clientSecret || !publishableKey) {
        throw new ApiError(503, "PAYMENTS_UNAVAILABLE", "Card payments are not configured");
      }
      setPay({ orderId: res.order.id, clientSecret: res.clientSecret, publishableKey, total: res.order.total / 100 });
      setPayOpen(true);
      setPlacing(false);
    } catch (e) {
      if (!isApiError(e, "NETWORK_ERROR")) keyRef.current = null;
      setPlacing(false);
      handleError(e);
    }
  };

  const successUrl = (orderId: string) => `/checkout/success?order=${encodeURIComponent(orderId)}`;

  return (
    <FlowPage title="Terms Of Service" backHref="/checkout" width="xl" asideClassName="md:w-auto">
      <CheckoutSteps current={2} skipInfo={!hasQuestions} className="mb-10" />
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 xl:gap-16">
        <section className="flex flex-col gap-6">
          <h1 className="font-display text-[30px] font-extrabold text-text md:text-[34px]">Event Terms of Service</h1>
          {event.terms?.body ? (
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-muted">{event.terms.body}</p>
          ) : (
            TERMS.map((t) => (
              <div key={t.title} className="flex flex-col gap-1.5">
                <h2 className="text-[17px] font-semibold text-text">{t.title}</h2>
                <p className="text-[15px] leading-relaxed text-muted">{t.text}</p>
              </div>
            ))
          )}
        </section>

        <section className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h2 className="text-[17px] font-semibold text-text">{event.title}</h2>
            <p className="text-[15px] leading-relaxed text-muted">
              Entry requires a valid NEST ticket (QR code) for this event. Tickets are personal to the order and may be checked at the door
              together with a photo ID. Re-selling tickets above face value is not allowed.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <h2 className="text-[17px] font-semibold text-text">Rules from the organizer</h2>
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-muted">
              {[event.rules, event.dressCode && `Dress code: ${event.dressCode}`, event.parking && `Parking: ${event.parking}`].filter(Boolean).join("\n") ||
                "Follow the venue's entry and conduct rules. The organizer and venue may refuse entry to anyone who breaks them."}
            </p>
          </div>
          {needsTerms ? (
            <div className="flex flex-col gap-1.5">
              <Checkbox
                checked={accepted}
                onChange={(v) => {
                  setAccepted(v);
                  if (v) setTermsError(false);
                }}
                label={<span className="text-text">I have read and accept the event terms</span>}
              />
              {termsError && !accepted && <p className="text-xs text-danger">Accept the event terms to continue</p>}
            </div>
          ) : (
            <p className="text-xs text-dim">By selecting Complete Purchase you agree to these terms.</p>
          )}
          <Button variant="white" size="lg" block onClick={complete} loading={placing} disabled={!quote && !quoteError} className="sm:max-w-[360px]">
            Complete Purchase
          </Button>
        </section>
      </div>
      {pay && (
        <StripePaymentModal
          open={payOpen}
          onClose={() => setPayOpen(false)}
          clientSecret={pay.clientSecret}
          publishableKey={pay.publishableKey}
          amountLabel={money(pay.total)}
          returnUrl={`${window.location.origin}${successUrl(pay.orderId)}`}
          onConfirmed={() => router.push(successUrl(pay.orderId))}
        />
      )}
    </FlowPage>
  );
}
