import type { AuctionsBidderFields, AuctionsSignInDetails } from "@auction/validators";

/**
 * The bidder as LAX Auctions sign-in sees them: Bid's profile plus Identity's verified phone.
 * No email: Identity judges that itself.
 */
export type AuctionsBidder = AuctionsBidderFields & { suspended: boolean };

export interface AuctionsBidderReader {
  find(subjectId: string): Promise<AuctionsBidder | null>;
}

export interface AuctionsSignInDetailsWriter {
  save(subjectId: string, details: AuctionsSignInDetails): Promise<void>;
}
