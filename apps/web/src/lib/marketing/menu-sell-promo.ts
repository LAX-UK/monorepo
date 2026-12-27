import { tilePictureSrc } from "@/components/layout/menu-tile-picture-node";
import { SELL_START_LABEL, sellIntakeHref } from "@/lib/marketing/sell-intake";
import type { PageCoverPick } from "@auction/types";

/** The promo tile's words (approved Sell copy). */
export const SELL_PROMO_TITLE = SELL_START_LABEL;
export const SELL_PROMO_LINE = "Free valuation from our specialists";

/** The Sell menu's one tile: where it leads, its words and the Sell page's cover picture. */
export type MenuSellPromo = {
  href: string;
  title: string;
  line: string;
  picture: { kind: "cover"; src: string; focal: { x: number; y: number } };
};

/**
 * The promo built from the Sell page cover staff chose. With no cover, or one whose address
 * cannot be built or resized (the tile draws through the image route), there is no promo and the panel stays the plain list.
 */
export function selectMenuSellPromo(cover: PageCoverPick | null): MenuSellPromo | null {
  if (!cover || !tilePictureSrc(cover.imageKey)) return null;
  return {
    href: sellIntakeHref(),
    title: SELL_PROMO_TITLE,
    line: SELL_PROMO_LINE,
    picture: { kind: "cover", src: cover.imageKey, focal: cover.focal },
  };
}
