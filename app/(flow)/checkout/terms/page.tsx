"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { applyPromo } from "@/lib/marketing";
import { useNest } from "@/lib/store";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { CheckoutSteps } from "@/components/ui/checkout-steps";
import { EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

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

function Terms() {
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const promo = params.get("promo") ?? undefined;
  const cart = useNest((s) => s.cart);
  const event = useNest((s) => (s.cart ? s.events.find((e) => e.id === s.cart!.eventId) : undefined));
  const addresses = useNest((s) => s.addresses);
  const orders = useNest((s) => s.orders);
  const placeOrder = useNest((s) => s.placeOrder);
  const [placing, setPlacing] = useState(false);

  if (placing) return <div className="grid min-h-screen place-items-center bg-bg text-dim">Placing order…</div>;
  if (!cart || !event || !cart.lines.length) {
    return (
      <FlowPage title="Terms Of Service" backHref="/dashboard" width="md" asideClassName="md:w-auto">
        <EmptyState title="Your cart is empty" action={<Button href="/dashboard">Explore events</Button>} />
      </FlowPage>
    );
  }

  const address = addresses.find((a) => a.isDefault) ?? addresses[0];
  const hasQuestions = (event.questions ?? []).length > 0;

  const complete = () => {
    if (!address) {
      toast("Add your billing details to continue", "error");
      router.push("/checkout/address");
      return;
    }
    // re-check the promo code: the cart or its limits may have changed since it was applied
    let discount = 0;
    if (promo) {
      const used = orders.filter((o) => o.eventId === event.id && o.promo === promo).length;
      const res = applyPromo(event, promo, cart.lines, used);
      if (res.error) {
        toast(`${promo}: ${res.error}`, "error");
        router.push("/checkout");
        return;
      }
      discount = res.fraction ?? 0;
    }
    setPlacing(true);
    const order = placeOrder(address, discount, discount > 0 ? promo : undefined);
    if (!order) {
      setPlacing(false);
      toast("Could not place the order", "error");
      return;
    }
    router.push(`/checkout/success?order=${order.id}`);
  };

  return (
    <FlowPage title="Terms Of Service" backHref="/checkout" width="xl" asideClassName="md:w-auto">
      <CheckoutSteps current={2} skipInfo={!hasQuestions} className="mb-10" />
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 xl:gap-16">
        <section className="flex flex-col gap-6">
          <h1 className="font-display text-[30px] font-extrabold text-text md:text-[34px]">Event Terms of Service</h1>
          {TERMS.map((t) => (
            <div key={t.title} className="flex flex-col gap-1.5">
              <h2 className="text-[17px] font-semibold text-text">{t.title}</h2>
              <p className="text-[15px] leading-relaxed text-muted">{t.text}</p>
            </div>
          ))}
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
          <p className="text-xs text-dim">By selecting Complete Purchase you agree to these terms.</p>
          <Button variant="white" size="lg" block onClick={complete} className="sm:max-w-[360px]">
            Complete Purchase
          </Button>
        </section>
      </div>
    </FlowPage>
  );
}
