import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import type { LaxProductId } from "@auction/lax-ecosystem";
import { PRODUCT_LABELS } from "./portfolio-labels";
import { type PortfolioSourceId, sourcesOfProducts } from "./portfolio-sources";

/**
 * The products live in this environment (an explicit setting, resolved once in the container),
 * and the product APIs that answer for them. The gateways, the page copy, the product cards and
 * the Selling menu all follow this one value.
 */
export type OfferedProducts = {
  products: readonly LaxProductId[];
  sources: readonly PortfolioSourceId[];
};

export function resolveOfferedProducts(products: readonly LaxProductId[]): OfferedProducts {
  return { products, sources: sourcesOfProducts(products) };
}

function joinNames(names: readonly string[], conjunction: "and" | "or"): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} ${conjunction} ${names[names.length - 1]}`;
}

/** "lax bid", "lax bid and lax shop", or "lax bid, lax shop and lax art". */
export function productNamesSentence(
  products: readonly LaxProductId[],
  conjunction: "and" | "or" = "and",
): string {
  return joinNames(
    products.map((product) => PRODUCT_LABELS[product]),
    conjunction,
  );
}

/**
 * "across lax bid and lax shop" for two or more products, "on lax bid" for one, so a sentence
 * never says "across" a single product.
 */
export function acrossProducts(products: readonly LaxProductId[]): string {
  return `${products.length > 1 ? "across" : "on"} ${productNamesSentence(products)}`;
}

/** "shared by lax bid and lax shop" for two or more products, "used by lax bid" for one. */
export function sharedByProducts(products: readonly LaxProductId[]): string {
  return `${products.length > 1 ? "shared by" : "used by"} ${productNamesSentence(products)}`;
}

/**
 * Where a sign-out reaches: lax account and every offered product, e.g. "lax account and
 * lax bid". A person is signed in to Account wherever they are signed in to a product.
 */
export function signedInProductNames(products: readonly LaxProductId[]): string {
  return joinNames(
    [LAX_PRODUCT_NAMES.account, ...products.map((product) => PRODUCT_LABELS[product])],
    "and",
  );
}
