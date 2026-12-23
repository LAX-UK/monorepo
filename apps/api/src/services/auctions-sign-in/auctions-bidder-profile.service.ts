import type { AuctionsBidderProfile } from "@auction/identity-contracts";
import { resolveAuctionsBidderDetails } from "@auction/validators";
import type { AuctionsBidder, AuctionsBidderReader } from "./auctions-sign-in.ports.js";

/**
 * Bid's part of a LAX Auctions sign-in: the bidder details the token carries, decided by the
 * same rule the "complete your details" page uses. The email and its confirmation stay with
 * Identity, which asks for this answer and signs the token.
 */
export function toAuctionsBidderProfile(bidder: AuctionsBidder | null): AuctionsBidderProfile {
  if (!bidder) return { status: "details_required" };
  if (bidder.suspended) return { status: "suspended" };
  const resolved = resolveAuctionsBidderDetails(bidder);
  return resolved.ok ? { status: "ready", ...resolved.details } : { status: "details_required" };
}

export class AuctionsBidderProfileService {
  constructor(private readonly bidders: AuctionsBidderReader) {}

  async read(subjectId: string): Promise<AuctionsBidderProfile> {
    return toAuctionsBidderProfile(await this.bidders.find(subjectId));
  }
}
