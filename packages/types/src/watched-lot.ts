import type { Sale } from "./sale.js";

/**
 * What a watched lot's row is told about its sale on a partner platform, on top of the lot's own
 * tags (`atgSaleState`, `atgClosed`, `atgSold`, `atgHammerPrice`). Absent for every other lot.
 *
 * - `listed`: the sale as the public catalogue reads it, with the fields the shared phase rule
 *   takes. Without `atgWhiteLabelUrl`, links go to the auction site's home page.
 * - `no_longer_shown`: the auction closed with nothing sold, so the public catalogue hides it.
 */
export type WatchedLotAtgSale =
  | ({ listing: "listed" } & Pick<
      Sale,
      | "status"
      | "sellingPlatform"
      | "atgAuctionState"
      | "atgDistribution"
      | "atgBiddingClosed"
      | "atgWhiteLabelUrl"
      | "startTime"
      | "endTime"
    >)
  | { listing: "no_longer_shown" };
