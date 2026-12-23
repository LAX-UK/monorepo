import { ATG_INTERNET_SURCHARGE_PERCENT, ATG_VAT_RATE_PERCENT } from "@auction/types";
import type { GapAuctionTypeAndListing } from "./gap-types.js";

/**
 * The charges ATG adds on top of the hammer price for auctions it hosts. ATG sets these, not LAX,
 * so they can differ from LAX's own charges on lax.bid. Every rate here is a percentage (VAT
 * of 20 is 20% of the charge it applies to); the mapper converts VAT to GAP's multiplier.
 */
export type AtgAuctionFees = {
  buyersPremiumVatRate: number;
  /** ATG's commission passed to the bidder, per auction type; null when ATG has not given one. */
  internetSurchargeRate: Readonly<Record<GapAuctionTypeAndListing, number | null>>;
  internetSurchargeVatRate: number;
};

/**
 * The rates live in `@auction/types` (`atg-fees`), so the sale and lot pages on lax.bid print the
 * same figures this worker sends to ATG.
 */
export const ATG_AUCTION_FEES: AtgAuctionFees = {
  buyersPremiumVatRate: ATG_VAT_RATE_PERCENT,
  internetSurchargeRate: ATG_INTERNET_SURCHARGE_PERCENT,
  internetSurchargeVatRate: ATG_VAT_RATE_PERCENT,
};
