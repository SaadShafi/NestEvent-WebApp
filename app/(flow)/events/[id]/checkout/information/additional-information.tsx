"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useNest } from "@/lib/store";
import type { CheckoutAnswers } from "@/lib/types";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { CheckoutSteps } from "@/components/ui/checkout-steps";
import { QuestionField, missingAnswer } from "@/components/ui/question-field";

/** Figma "Additional Information": the organizer's checkout questions, between Cart and Payment. */
export function AdditionalInformation({ id }: { id: string }) {
  const router = useRouter();
  const event = useNest((s) => s.events.find((e) => e.id === id));
  const cart = useNest((s) => s.cart);
  const user = useNest((s) => s.user);
  const hydrated = useNest((s) => s.hydrated);
  const setCartAnswers = useNest((s) => s.setCartAnswers);
  const questions = event?.questions ?? [];
  const hasCart = !!cart && cart.eventId === id && cart.lines.length > 0;

  useEffect(() => {
    if (!hydrated) return;
    if (!hasCart) router.replace(`/events/${id}/checkout`);
    else if (questions.length === 0) router.replace("/checkout");
  }, [hydrated, hasCart, questions.length, id, router]);

  const [answers, setAnswers] = useState<CheckoutAnswers>(() => {
    const saved = cart?.eventId === id ? cart.answers : undefined;
    if (saved) return saved;
    const name = user ? `${user.firstName} ${user.lastName}`.trim() : "";
    // prefill an obvious "name" text question with the signed-in user's name
    return Object.fromEntries(questions.filter((q) => q.type === "text" && /name/i.test(q.label) && name).map((q) => [q.id, name]));
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (!event || !hasCart || questions.length === 0) {
    return <div className="grid min-h-screen place-items-center bg-bg text-dim">Loading…</div>;
  }

  const set = (qid: string, v: string | string[]) => {
    setAnswers((a) => ({ ...a, [qid]: v }));
    if (errors[qid]) setErrors((e) => ({ ...e, [qid]: "" }));
  };

  const submit = () => {
    const e: Record<string, string> = {};
    for (const q of questions) {
      const err = missingAnswer(q, answers[q.id]);
      if (err) e[q.id] = err;
    }
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    setCartAnswers(answers);
    router.push("/checkout");
  };

  return (
    <FlowPage title="Back" backHref={`/events/${id}/checkout`} width="full">
      <div className="flex flex-col gap-10">
        <CheckoutSteps current={1} />
        <div className="flex max-w-[640px] flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-[34px] font-extrabold leading-tight text-text md:text-[44px]">Additional Information</h1>
            <p className="text-[15px] text-muted">{event.organizerName} asks a few questions before you pay.</p>
          </div>
          {questions.map((q) => (
            <QuestionField key={q.id} q={q} value={answers[q.id]} error={errors[q.id]} onChange={(v) => set(q.id, v)} />
          ))}
          <Button size="lg" block onClick={submit} className="mt-2">
            Continue to Payment
          </Button>
        </div>
      </div>
    </FlowPage>
  );
}
