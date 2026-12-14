import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import type { LaxResourceId } from "@auction/identity-contracts";
import type { LaxProductId } from "@auction/lax-ecosystem";

/**
 * The product APIs that answer for a person's works and money. lax shop and lax art share one
 * API, so one source covers both and its rows say which product they belong to.
 */
export const PORTFOLIO_SOURCES = ["bid", "shop"] as const;
export type PortfolioSourceId = (typeof PORTFOLIO_SOURCES)[number];

/** lax shop and lax art share one API, so one source covers both products. */
const SOURCE_PRODUCTS: Readonly<Record<PortfolioSourceId, readonly LaxProductId[]>> = {
  bid: ["bid"],
  shop: ["shop", "art"],
};

/** The products behind the given sources, in source order. */
export function productsOfSources(sources: readonly PortfolioSourceId[]): LaxProductId[] {
  return sources.flatMap((source) => SOURCE_PRODUCTS[source]);
}

/** The sources that answer for the given products, in source order. */
export function sourcesOfProducts(products: readonly LaxProductId[]): PortfolioSourceId[] {
  return PORTFOLIO_SOURCES.filter((source) =>
    SOURCE_PRODUCTS[source].some((product) => products.includes(product)),
  );
}

export type PortfolioSourceDescriptor = {
  /** How a failure names the source to the person. */
  label: string;
  resource: LaxResourceId;
  portfolioPath: string;
  moneyPath: string;
};

export const PORTFOLIO_SOURCE_DESCRIPTORS: Readonly<
  Record<PortfolioSourceId, PortfolioSourceDescriptor>
> = {
  bid: {
    label: LAX_PRODUCT_NAMES.bid,
    resource: "lax-bid-api",
    portfolioPath: "/users/me/lax-portfolio",
    moneyPath: "/users/me/lax-money",
  },
  shop: {
    label: `${LAX_PRODUCT_NAMES.shop} and ${LAX_PRODUCT_NAMES.art}`,
    resource: "lax-shop-api",
    portfolioPath: "/v1/me/lax-portfolio",
    moneyPath: "/v1/me/lax-money",
  },
};

/**
 * What one source answered: its rows, that it could not answer at all (an outage), or that this
 * environment does not offer it. `not_offered` is not a failure: it is never reported to the
 * person and never counted.
 */
export type SourceResult<Row> =
  | { status: "ok"; rows: readonly Row[]; partial: boolean }
  | { status: "unavailable" }
  | { status: "not_offered" };

export type SourceResults<Row> = Record<PortfolioSourceId, SourceResult<Row>>;
