import { AccountShell } from "@/components/account-shell";
import { EMPTY_STATE } from "@/components/account-ui";
import { AccountPageHeader } from "@/components/account-ui";
import { AccountUnavailable } from "@/components/account-unavailable";
import { PortfolioMoney } from "@/components/portfolio-money";
import { PortfolioNotices } from "@/components/portfolio-notices";
import { loadMoneyEntries } from "@/server/application/load-portfolio-data";
import { getLaxAccountContainer } from "@/server/container";
import { buildOfferedProductHrefs } from "@/server/domain/account-products.vm";
import { acrossProducts, productNamesSentence } from "@/server/domain/offered-products";
import { buildSourceNotices } from "@/server/domain/portfolio-composition";
import { buildMoneyPage } from "@/server/domain/portfolio-money-page.vm";
import { type PortfolioSearchParams, parseMoneyQuery } from "@/server/domain/portfolio-query";
import { PORTFOLIO_ROUTES } from "@/server/domain/portfolio-routes";
import { productPageTitle } from "@auction/branding";
import { EmptyState } from "@auction/ui/lax/empty-state";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: productPageTitle("account", "Money") };

/** Totals per business and currency, then every payment line in a ledger. Read-only. */
export default async function PortfolioMoneyPage({
  searchParams,
}: {
  searchParams: Promise<PortfolioSearchParams>;
}) {
  const [params, loaded] = await Promise.all([searchParams, loadMoneyEntries()]);
  if (loaded.status === "unavailable")
    return <AccountUnavailable retryHref={PORTFOLIO_ROUTES.money} />;
  if (loaded.status === "unsigned") redirect(`/api/auth/login?returnTo=${PORTFOLIO_ROUTES.money}`);

  const filter = parseMoneyQuery(params);
  const page = buildMoneyPage(loaded.rows, filter, loaded.complete);
  const { config, offered } = getLaxAccountContainer();
  const { products } = offered;
  const productHrefs = buildOfferedProductHrefs(config, products);

  return (
    <AccountShell width="wide">
      <AccountPageHeader
        title="Money"
        description={`Payments, payouts and refunds ${acrossProducts(products)}.`}
        productHrefs={productHrefs}
      />
      <PortfolioNotices
        notices={buildSourceNotices(loaded, "money")}
        retryHref={PORTFOLIO_ROUTES.money}
      />
      {page.showEmptyState ? (
        <EmptyState
          illustration="ledger"
          className={EMPTY_STATE}
          headingLevel="h2"
          title="No money to show yet"
          description={`Payments, payouts and refunds from ${productNamesSentence(products)} appear here.`}
        />
      ) : page.money.isEmpty ? null : (
        <PortfolioMoney
          page={page}
          filter={filter}
          action={PORTFOLIO_ROUTES.money}
          totalCount={loaded.rows.length}
          productHrefs={productHrefs}
        />
      )}
    </AccountShell>
  );
}
