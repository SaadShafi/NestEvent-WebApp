"use client";

import { Suspense } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { DisplayTitle } from "@/components/ui/primitives";
import { WalletLoading, WalletReady } from "../_components/wallet-ui";
import { PayoutAccount } from "../_components/payout-account";

export default function BankAccountsPage() {
  return (
    <FlowPage title="Back" backHref="/settings" width="md">
      <div className="flex flex-col gap-7">
        <DisplayTitle sub="Payouts go to the bank account on your Stripe payout account. Bank details are entered securely on Stripe.">
          Bank Accounts
        </DisplayTitle>
        <WalletReady>
          <Suspense fallback={<WalletLoading />}>
            <PayoutAccount />
          </Suspense>
        </WalletReady>
      </div>
    </FlowPage>
  );
}
