import "server-only";

import { type AtgBidsPointerVm, buildAtgBidsPointer } from "@/lib/bid/atg-bids-pointer";
import { atgBidHref } from "@/lib/catalog/atg-bid-link";
import { MENU_AUCTIONS_TIMEOUT_MS } from "@/lib/marketing/menu-auctions.composer";
import { readOpenMenuSales } from "@/lib/marketing/menu-auctions.server";
import { resolveWithin } from "@auction/marketing-ui/resolve-within";

/**
 * The pointer row for My bids, or null with no open ATG sale, when the sales cannot be read, or
 * when they are not read within the header menu's wait: My bids never waits on the hint.
 */
export async function loadAtgBidsPointer(): Promise<AtgBidsPointerVm | null> {
  const read = readOpenMenuSales().then(
    (rows) => buildAtgBidsPointer(rows, atgBidHref()),
    () => null,
  );
  return resolveWithin<AtgBidsPointerVm | null>(read, MENU_AUCTIONS_TIMEOUT_MS, null);
}
