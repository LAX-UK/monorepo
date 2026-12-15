import { AccountUnavailableState } from "@/components/account-unavailable";
import { CollectionCard } from "@/components/collection-card";
import { PortfolioAttention } from "@/components/portfolio-attention";
import { PortfolioEmptyState } from "@/components/portfolio-empty-state";
import { PortfolioHoldings } from "@/components/portfolio-holdings";
import { PortfolioNotices } from "@/components/portfolio-notices";
import { loadPortfolioPageItems } from "@/server/application/load-portfolio-page";
import { getLaxAccountContainer } from "@/server/container";
import { buildAccountProducts } from "@/server/domain/account-products.vm";
import { unansweredProducts } from "@/server/domain/home-products-status";
import { productNamesSentence } from "@/server/domain/offered-products";
import { buildSourceNotices } from "@/server/domain/portfolio-composition";
import { buildPortfolioPage } from "@/server/domain/portfolio-page.vm";
import { type PortfolioSearchParams, parseHoldingsQuery } from "@/server/domain/portfolio-query";
import { PORTFOLIO_ROUTES } from "@/server/domain/portfolio-routes";
import { redirect } from "next/navigation";

/**
 * What the products tell us about the person's works: the notices, the empty state or the
 * collection, what needs you and the holdings. It waits on every product (each has up to four
 * seconds to answer), so the page puts it behind `Suspense` and shows the title and menu first.
 */
export async function PortfolioSections({ params }: { params: PortfolioSearchParams }) {
  const loaded = await loadPortfolioPageItems();
  if (loaded.status === "unavailable")
    return <AccountUnavailableState retryHref={PORTFOLIO_ROUTES.overview} headingLevel="h2" />;
  if (loaded.status === "unsigned")
    redirect(`/api/auth/login?returnTo=${PORTFOLIO_ROUTES.overview}`);

  const { config, offered } = getLaxAccountContainer();
  const filter = parseHoldingsQuery(params);
  const page = buildPortfolioPage(
    loaded.rows,
    filter,
    loaded.complete,
    unansweredProducts(loaded.unavailable),
  );
  const payHref = page.attention.find((row) => row.external)?.href ?? null;
  const isNewCollector = page.emptyState === "new_collector";

  return (
    <>
      <PortfolioNotices
        notices={buildSourceNotices(loaded, "items")}
        retryHref={PORTFOLIO_ROUTES.overview}
      />
      {page.emptyState ? (
        <PortfolioEmptyState
          kind={page.emptyState}
          products={buildAccountProducts(config, offered.products)}
          payHref={payHref}
          offeredNames={productNamesSentence(offered.products)}
        />
      ) : null}
      {isNewCollector || loaded.rows.length === 0 ? null : (
        <>
          <CollectionCard
            collection={page.collection}
            chart={page.worksByProduct}
            incompleteNote={null}
            showNotes
          />
          <PortfolioAttention rows={page.attention} />
          <PortfolioHoldings
            holdings={page.holdings}
            options={page.options}
            filter={filter}
            action={PORTFOLIO_ROUTES.overview}
            totalCount={loaded.rows.length}
            imageOrigins={config.mediaOrigins}
          />
          <p className="text-sm">
            <a href={PORTFOLIO_ROUTES.money} className="underline">
              See your money across lax
            </a>
          </p>
        </>
      )}
    </>
  );
}
