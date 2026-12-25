import "server-only";

import {
  type BidCeilingLoad,
  getServerPlatformBidCeiling,
} from "@/lib/data/http/bid-ceiling.server";

/** Settings › Bidding: the platform default bid ceiling, or that lax bid did not answer. */
export function loadBiddingSettingsPage(): Promise<BidCeilingLoad> {
  return getServerPlatformBidCeiling();
}
