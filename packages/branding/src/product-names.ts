import type { LaxBrandProduct } from "./brand-identity.js";

/**
 * How each product is named in text: lower case, plain, never as a domain. This is the one table
 * the family bar, product doors, footers, tab titles, manifests, email sender names and alt text
 * read. Logos, lockups and registered company names are separate and do not follow it. Kept apart
 * from the legal entities so a client bundle that needs only the names does not ship the addresses.
 */
export const LAX_PRODUCT_NAMES: Readonly<Record<LaxBrandProduct, string>> = {
  bid: "lax bid",
  shop: "lax shop",
  art: "lax art",
  account: "lax account",
};

/** The one order every product shows the family in; it never changes with the current product. */
export const LAX_FAMILY_ORDER = [
  "art",
  "shop",
  "bid",
  "account",
] as const satisfies readonly LaxBrandProduct[];
