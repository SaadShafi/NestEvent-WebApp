"use client";

import { Suspense } from "react";
import { FlowPage } from "@/components/shell/flow-layout";
import { DisplayTitle } from "@/components/ui/primitives";
import { WalletLoading, WalletReady } from "../../_components/wallet-ui";
import { PayoutAccount } from "../../_components/payout-account";

/** "Add Bank Details" now happens on Stripe: the owner connects (or continues) their Stripe Express payout account. */
export default function AddBankPage() {
  return (
    <FlowPage title="Back" backHref="/organizer/wallet/bank-accounts" width="sm">
      <div className="flex flex-col gap-7">
        <DisplayTitle sub="You'll enter your bank details securely on Stripe, then come back here.">
          Add Bank
          <br />
          Details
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
