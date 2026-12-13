import { AccountShell } from "@/components/account-shell";
import { PayoutAccountLoading, SellingListLoading } from "@/components/loading/selling-loadings";
import { PayoutAccountCard } from "@/components/selling/payout-account-card.client";
import { SellingPageHeader, openSellingPage } from "@/components/selling/selling-page";
import { SellingLoadError } from "@/components/selling/selling-parts";
import { SellingPayoutsList } from "@/components/selling/selling-payouts";
import {
  loadPayoutAccountSection,
  loadPayoutsSection,
} from "@/server/application/load-selling-sections";
import { getLaxAccountContainer } from "@/server/container";
import { SELLING_ROUTES } from "@/server/domain/selling/selling-routes";
import type { SessionHandle } from "@/server/ports/portfolio-gateway";
import type { Metadata } from "next";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Payouts" };

async function PayoutAccountSection({ handle }: { handle: SessionHandle }) {
  const loaded = await loadPayoutAccountSection(handle);
  if (loaded.status === "unavailable") {
    return (
      <SellingLoadError
        title="We couldn't check your payout setup"
        retryHref={SELLING_ROUTES.payouts}
      />
    );
  }
  return <PayoutAccountCard account={loaded.view} />;
}

async function PayoutsSection({ handle }: { handle: SessionHandle }) {
  const loaded = await loadPayoutsSection(handle);
  if (loaded.status === "unavailable") {
    return (
      <SellingLoadError title="We couldn't load your payouts" retryHref={SELLING_ROUTES.payouts} />
    );
  }
  return <SellingPayoutsList list={loaded.view} />;
}

/** The bank account lax pays into, and every payout made or due. */
export default async function SellingPayoutsPage() {
  const opened = await openSellingPage("payouts");
  if ("instead" in opened) return opened.instead;
  const { handle } = opened.ready;
  const { productHrefs } = getLaxAccountContainer();
  return (
    <AccountShell width="wide">
      <SellingPageHeader
        ready={opened.ready}
        tool="payouts"
        title="Payouts"
        description="Where lax pays you for sales on lax shop and lax art, and every payout made or due."
        productHrefs={productHrefs}
      />
      <Suspense fallback={<PayoutAccountLoading />}>
        <PayoutAccountSection handle={handle} />
      </Suspense>
      <Suspense fallback={<SellingListLoading label="Loading your payouts" control={false} />}>
        <PayoutsSection handle={handle} />
      </Suspense>
    </AccountShell>
  );
}
