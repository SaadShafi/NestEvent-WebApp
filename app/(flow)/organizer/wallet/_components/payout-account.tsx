"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorMessage, isApiError } from "@/lib/api";
import type { StripeStatusDto } from "@/lib/api/types";
import { useActiveOrg } from "@/lib/wallet-store";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { IconBank, WalletLoading, usePayoutActions, useStripeReturn } from "./wallet-ui";

/** Stripe Express payout account: status + Connect payouts / Manage bank account. */
export function PayoutAccount({ panel = false }: { panel?: boolean }) {
  const { orgId, isOwner } = useActiveOrg();
  const [status, setStatus] = useState<StripeStatusDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const payout = usePayoutActions(orgId);

  const load = useCallback(() => {
    if (!orgId || !isOwner) return;
    api.organizations
      .stripeStatus(orgId)
      .then((s) => {
        setStatus(s);
        setError(null);
      })
      .catch((e) =>
        setError(isApiError(e, "PAYMENTS_UNAVAILABLE") ? "Stripe payouts aren't available right now. Please try again later." : errorMessage(e)),
      );
  }, [orgId, isOwner]);

  useEffect(load, [load]);
  useStripeReturn(orgId, load);

  if (!isOwner) {
    return <EmptyState title="Owner only" sub="Only the organization owner can manage the payout account and withdraw earnings." />;
  }
  if (!status && !error) return <WalletLoading />;
  if (!status) return <EmptyState title="Couldn't load your payout account" sub={error ?? undefined} action={<Button onClick={load}>Try again</Button>} />;

  const ready = status.connected && status.payoutsEnabled;
  const sub = !status.connected
    ? "Not connected yet"
    : ready
      ? "Payouts enabled"
      : status.detailsSubmitted
        ? "Stripe is reviewing your details"
        : `Setup incomplete${status.requirementsDue?.length ? ` · ${status.requirementsDue.length} item${status.requirementsDue.length > 1 ? "s" : ""} due` : ""}`;

  return (
    <>
      <div
        className={cn(
          panel
            ? "flex items-center gap-3 rounded-[18px] border bg-[#0d0d0d] px-4 py-3"
            : "flex items-center gap-3 rounded-[24px] border bg-surface-2 p-3 pr-4 transition sm:gap-4 sm:p-4",
          ready ? "border-accent/70" : "border-transparent",
        )}
      >
        <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-full text-accent", panel ? "bg-[#2a1a0c]" : "bg-black")}>
          <IconBank size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-[15px] font-semibold text-text">Stripe payout account</span>
            {ready && <Badge className="h-6 shrink-0 px-2.5 text-[11px]">Default</Badge>}
          </span>
          <span className="block truncate text-xs text-dim">{sub}</span>
        </span>
      </div>

      {ready ? (
        <Button variant="white" size={panel ? "md" : "lg"} block loading={payout.busy === "manage"} onClick={payout.manage} icon={<IconBank size={18} />}>
          Manage bank account
        </Button>
      ) : (
        <Button variant="white" size={panel ? "md" : "lg"} block loading={payout.busy === "connect"} onClick={payout.connect} icon={<IconBank size={18} />}>
          {status.connected ? "Continue setup" : "Connect payouts"}
        </Button>
      )}
    </>
  );
}
