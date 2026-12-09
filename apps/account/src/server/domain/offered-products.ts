import type { LaxProductId } from "@auction/lax-ecosystem";
import type { LaxAccountConfig } from "../config";
import { productsOfSources } from "./home-products-status";
import { PRODUCT_LABELS } from "./portfolio-labels";
import { PORTFOLIO_SOURCES, type PortfolioSourceId } from "./portfolio-sources";

/** What decides whether a product is offered here: whether its API is configured. */
type OfferedConfig = Pick<LaxAccountConfig, "shopApiUrl">;

/**
 * Which product APIs this environment offers. LAX Bid is always offered, because Account is part
 * of it; LAX Shop and lax.art share one API, so both are offered exactly when it is configured.
 * This is the one place that answers the question: the gateways, the page copy and the Selling
 * menu all follow it.
 */
export function offeredSources(config: OfferedConfig): PortfolioSourceId[] {
  return PORTFOLIO_SOURCES.filter((source) => source === "bid" || Boolean(config.shopApiUrl));
}

/** The products this environment offers, in the order their names are listed. */
export function offeredProducts(config: OfferedConfig): LaxProductId[] {
  return productsOfSources(offeredSources(config));
}

function joinNames(names: readonly string[], conjunction: "and" | "or"): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} ${conjunction} ${names[names.length - 1]}`;
}

/** "LAX Bid", "LAX Bid and LAX Shop", or "LAX Bid, LAX Shop and lax.art". */
export function productNamesSentence(
  products: readonly LaxProductId[],
  conjunction: "and" | "or" = "and",
): string {
  return joinNames(
    products.map((product) => PRODUCT_LABELS[product]),
    conjunction,
  );
}

/** The offered products as a phrase for copy, e.g. "LAX Bid, LAX Shop and lax.art". */
export function offeredProductNames(config: OfferedConfig): string {
  return productNamesSentence(offeredProducts(config));
}

/** The offered products as a phrase with "or", e.g. "LAX Bid, LAX Shop or lax.art". */
export function offeredProductNamesAny(config: OfferedConfig): string {
  return productNamesSentence(offeredProducts(config), "or");
}

/**
 * Where a sign-out reaches: LAX Account and every offered product, e.g. "LAX Account and
 * LAX Bid". A person is signed in to Account wherever they are signed in to a product.
 */
export function signedInProductNames(config: OfferedConfig): string {
  return joinNames(
    ["LAX Account", ...offeredProducts(config).map((product) => PRODUCT_LABELS[product])],
    "and",
  );
}
