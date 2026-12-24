import { type MenuSellPromo, selectMenuSellPromo } from "@/lib/marketing/menu-sell-promo";
import { resolveWithin } from "@auction/marketing-ui/resolve-within";
import type { PageCoverKey, PageCoverPick } from "@auction/types";

/** The header never waits longer than this for the page covers; a warm cache answers well within it. */
export const MENU_SELL_PROMO_TIMEOUT_MS = 1200;

/** The slice of the public page covers the menu reads; a failed read gives no cover. */
export type MenuSellPromoCoverReader = (page: PageCoverKey) => Promise<PageCoverPick | null>;

/**
 * The Sell menu's promo: none (the plain list) on any failure and after the timeout, so a slow or
 * broken read never holds up or breaks the header.
 */
export async function composeMenuSellPromo(
  read: MenuSellPromoCoverReader,
  options: { timeoutMs?: number } = {},
): Promise<MenuSellPromo | null> {
  const { timeoutMs = MENU_SELL_PROMO_TIMEOUT_MS } = options;
  return resolveWithin<MenuSellPromo | null>(
    read("sell")
      .then(selectMenuSellPromo)
      .catch(() => null),
    timeoutMs,
    null,
  );
}
