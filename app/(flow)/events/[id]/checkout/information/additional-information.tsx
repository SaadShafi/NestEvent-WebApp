"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { uploadFile } from "@/lib/api";
import { fileKeyOf, useApiEvent } from "@/lib/checkout";
import { useNest } from "@/lib/store";
import type { CheckoutAnswers } from "@/lib/types";
import { FlowPage } from "@/components/shell/flow-layout";
import { Button } from "@/components/ui/button";
import { CheckoutSteps } from "@/components/ui/checkout-steps";
import { Spinner } from "@/components/ui/primitives";
import { QuestionField, missingAnswer } from "@/components/ui/question-field";

/** Figma "Additional Information": the organizer's checkout questions, between Cart and Payment. */
export function AdditionalInformation({ id }: { id: string }) {
  const router = useRouter();
  const { event, loading } = useApiEvent(id);
  const cart = useNest((s) => s.cart);
  const user = useNest((s) => s.user);
  const hydrated = useNest((s) => s.hydrated);
  const setCartAnswers = useNest((s) => s.setCartAnswers);
  const questions = event?.questions ?? [];
  const hasCart = !!cart && cart.eventId === id && cart.lines.length > 0;

  useEffect(() => {
    if (!hydrated) return;
    if (!hasCart) router.replace(`/events/${id}/checkout`);
    else if (event && !loading && questions.length === 0) router.replace("/checkout");
  }, [hydrated, hasCart, event, loading, questions.length, id, router]);

  const [answers, setAnswers] = useState<CheckoutAnswers | null>(() => (cart?.eventId === id && cart.answers ? cart.answers : null));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploads, setUploads] = useState(0);

  if (!event || !hasCart || questions.length === 0) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg text-dim">
        <Spinner />
      </div>
    );
  }

  // prefill an obvious "name" text question with the signed-in user's name (once the questions are known)
  const name = user ? `${user.firstName} ${user.lastName}`.trim() : "";
  const current: CheckoutAnswers =
    answers ?? Object.fromEntries(questions.filter((q) => q.type === "text" && /name/i.test(q.label) && name).map((q) => [q.id, name]));

  const set = (qid: string, v: string | string[], extra?: CheckoutAnswers) => {
    setAnswers((a) => ({ ...(a ?? current), [qid]: v, ...extra }));
    if (errors[qid]) setErrors((e) => ({ ...e, [qid]: "" }));
  };

  // file questions: presign → PUT → confirm (purpose checkout_upload); the key goes on the order as fileKey
  const upload = async (qid: string, file: File) => {
    setUploads((n) => n + 1);
    try {
      const res = await uploadFile(file, "checkout_upload");
      set(qid, file.name, { [fileKeyOf(qid)]: res.key });
    } finally {
      setUploads((n) => n - 1);
    }
  };

  const submit = () => {
    const e: Record<string, string> = {};
    for (const q of questions) {
      const err = missingAnswer(q, current[q.id]) ?? (q.type === "file" && current[q.id] && !current[fileKeyOf(q.id)] ? "Upload the file again" : undefined);
      if (err) e[q.id] = err;
    }
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    setCartAnswers(current);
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
            <QuestionField
              key={q.id}
              q={q}
              value={current[q.id]}
              error={errors[q.id]}
              onChange={(v) => set(q.id, v)}
              onFile={q.type === "file" ? (f) => upload(q.id, f) : undefined}
            />
          ))}
          <Button size="lg" block onClick={submit} loading={uploads > 0} className="mt-2">
            Continue to Payment
          </Button>
        </div>
      </div>
    </FlowPage>
  );
}
