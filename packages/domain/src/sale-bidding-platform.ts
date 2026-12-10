/** Where a sale is bid on: LAX's own bidding, or the partner platform that runs it. */
export const SALE_BIDDING_PLATFORMS = ["lax", "atg"] as const;

export type SaleBiddingPlatform = (typeof SALE_BIDDING_PLATFORMS)[number];

/** A sale on a partner platform is bid on there, so LAX's own bidding rules do not describe it. */
export function isPartnerBiddingPlatform(platform: SaleBiddingPlatform | undefined): boolean {
  return platform === "atg";
}
