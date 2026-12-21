"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/form";
import { IconCard } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { feeSummary } from "@/lib/pricing";
import { AddButton, ListRow, RowActions, StepShell } from "../_lib/wizard-ui";
import { useDraft, WIZARD, wizardNav } from "../_lib/use-draft";

/** Figma "Custom Checkout Fees": list of fees with on/off toggles, + Add Custom Fee, Save & Continue. */
export default function CheckoutFeesPage() {
  const router = useRouter();
  const toast = useToast();
  const { draft, patch, ready } = useDraft();
  const nav = wizardNav(WIZARD.fees, draft);
  const fees = draft?.fees ?? [];
  const nameOf = (id: string) => draft?.ticketTypes?.find((t) => t.id === id)?.name;

  return (
    <StepShell
      back={nav.back}
      title={
        <>
          Custom
          <br />
          Checkout Fees
        </>
      }
      sub="Add extra fees to the checkout, such as facility, service or security fees. Turn a fee off to stop charging it."
    >
      {!ready ? (
        <p className="text-dim">Loading…</p>
      ) : fees.length === 0 ? (
        <p className="rounded-[24px] bg-surface-2 px-6 py-6 text-sm text-dim">No custom fees yet. Guests only pay the ticket price and tax.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {fees.map((f) => (
            <ListRow
              key={f.id}
              icon={<IconCard size={20} />}
              title={f.name}
              sub={feeSummary(f, nameOf)}
              active={f.enabled}
              right={
                <>
                  <Toggle
                    checked={f.enabled}
                    label={`${f.name} on/off`}
                    onChange={(v) => patch({ fees: fees.map((x) => (x.id === f.id ? { ...x, enabled: v } : x)) })}
                  />
                  <RowActions
                    label={f.name}
                    onEdit={() => router.push(`${WIZARD.feesAdd}?edit=${f.id}`)}
                    onDelete={() => {
                      patch({ fees: fees.filter((x) => x.id !== f.id) });
                      toast(`${f.name} removed`, "info");
                    }}
                  />
                </>
              }
            />
          ))}
        </div>
      )}

      <AddButton onClick={() => router.push(WIZARD.feesAdd)}>Add Custom Fee</AddButton>

      <Button variant="white" size="lg" block disabled={!ready} onClick={() => router.push(nav.next)}>
        Save &amp; Continue
      </Button>
    </StepShell>
  );
}
