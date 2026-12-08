import type { LaxBrandProduct } from "./brand-identity.js";

/**
 * How each product is written. The gallery is always "lax.art", never "LAX Art". Kept apart from
 * the legal entities so a client bundle that needs only the names does not ship the addresses.
 */
export const LAX_PRODUCT_NAMES: Readonly<Record<LaxBrandProduct, string>> = {
  bid: "LAX Bid",
  shop: "LAX Shop",
  art: "lax.art",
  account: "LAX Account",
};
