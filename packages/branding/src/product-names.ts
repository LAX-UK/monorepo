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

/**
 * How each product was written before the family named itself in lower case. Search engines keep
 * matching people who search the old way when these sit in schema.org `alternateName`.
 */
export const LAX_PRODUCT_FORMER_NAMES: Readonly<Record<LaxBrandProduct, readonly string[]>> = {
  bid: ["LAX Bid", "lax.bid"],
  shop: ["LAX Shop"],
  art: ["lax.art"],
  account: ["LAX Account"],
};

/** A run of copy: plain text, or the full name of one product. */
export type ProductNameSegment =
  | { kind: "text"; text: string }
  | { kind: "product"; product: LaxBrandProduct; text: string };

const escapeForPattern = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PRODUCTS = Object.keys(LAX_PRODUCT_NAMES) as LaxBrandProduct[];
const PRODUCT_OF_NAME = new Map<string, LaxBrandProduct>(
  PRODUCTS.map((product) => [LAX_PRODUCT_NAMES[product], product]),
);
// A name followed by " admin" ("lax shop admin", "lax bid admin") is a different thing, not a
// mention of the product, so it stays plain text.
const NAME_PATTERN = new RegExp(
  `\\b(${PRODUCTS.map((product) => escapeForPattern(LAX_PRODUCT_NAMES[product])).join("|")})\\b(?! admin\\b)`,
  "g",
);

/**
 * Splits copy into plain runs and full product names ("lax bid", "lax shop", "lax art",
 * "lax account"). Bare words such as "Bid" are left alone, because they are also ordinary words.
 * Joining the segments' text gives the input back.
 */
export function splitProductNames(text: string): ProductNameSegment[] {
  const parts = text.split(NAME_PATTERN);
  const segments: ProductNameSegment[] = [];
  parts.forEach((part, index) => {
    // The split keeps captured names at odd indexes.
    const product = index % 2 === 1 ? PRODUCT_OF_NAME.get(part) : undefined;
    if (product) segments.push({ kind: "product", product, text: part });
    else if (part !== "") segments.push({ kind: "text", text: part });
  });
  return segments;
}
