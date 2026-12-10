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
  const candidates: Array<[AccountProductId, string, string, string | undefined]> = [
    ["art", "lax.art", "Discover original art.", config.laxArtPublicUrl],
    ["shop", "LAX Shop", "Browse signed and limited editions.", config.shopPublicUrl],
    ["bid", "LAX Bid", "Find your next lot.", config.bidPublicUrl],
  ];
  return candidates.flatMap(([id, name, invitation, href]) =>
    href && offered.includes(id) ? [{ id, name, invitation, href }] : [],
  );
}
