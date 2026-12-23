import { LAX_PRODUCT_NAMES } from "@auction/branding";
import type { LaxProductId } from "@auction/lax-ecosystem";
import type { LaxAccountConfig } from "../config";

export type AccountProductId = "bid" | "shop" | "art";

export type AccountProductVm = {
  id: AccountProductId;
  name: string;
  /** What the card says when the person has nothing in the product yet. */
  invitation: string;
  href: string;
};

/** The order the product cards and actions are shown in. */
const CARD_ORDER: readonly AccountProductId[] = ["art", "shop", "bid"];

/** The given products in the order the cards show them, for copy that sits beside the cards. */
export function productsInCardOrder(products: readonly LaxProductId[]): LaxProductId[] {
  return CARD_ORDER.filter((id) => products.includes(id));
}

/**
 * The products this one account signs in to: those offered here, and with a configured URL, so
 * nothing links nowhere. Account does not know which products the person has used, so no card
 * claims usage.
 */
export function buildAccountProducts(
  config: Pick<LaxAccountConfig, "bidPublicUrl" | "shopPublicUrl" | "laxArtPublicUrl">,
  offered: readonly LaxProductId[],
): AccountProductVm[] {
  const candidates: Array<[AccountProductId, string, string | undefined]> = [
    ["art", "Discover original art.", config.laxArtPublicUrl],
    ["shop", "Browse signed and limited editions.", config.shopPublicUrl],
    ["bid", "Find your next lot.", config.bidPublicUrl],
  ];
  return candidates.flatMap(([id, invitation, href]) =>
    href && offered.includes(id) ? [{ id, name: LAX_PRODUCT_NAMES[id], invitation, href }] : [],
  );
}

/**
 * Each offered product's home page by id, for copy that links a product's name. Built from the
 * same list as the cards, so a name is never linked where a card would not be shown.
 */
export function buildProductHrefs(
  products: readonly AccountProductVm[],
): Partial<Record<AccountProductId, string>> {
  return Object.fromEntries(products.map((product) => [product.id, product.href]));
}

/**
 * The home page of each product this environment offers, ready for copy that links the first
 * mention of a product (docs/design/product-names.md). A product that is not offered, or has no URL, has no entry, so its
 * name stays plain text.
 */
export function buildOfferedProductHrefs(
  config: Pick<LaxAccountConfig, "bidPublicUrl" | "shopPublicUrl" | "laxArtPublicUrl">,
  offered: readonly LaxProductId[],
): Partial<Record<AccountProductId, string>> {
  return buildProductHrefs(buildAccountProducts(config, offered));
}
