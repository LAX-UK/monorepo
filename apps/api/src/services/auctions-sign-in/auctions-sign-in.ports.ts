import type { AuctionsSignInDetails, AuctionsSignInProfile } from "@auction/validators";

/** The bidder as LAX Auctions sign-in sees them: Bid's profile plus Identity's verified phone. */
export type AuctionsBidder = AuctionsSignInProfile & { suspended: boolean };

export interface AuctionsBidderReader {
  find(subjectId: string): Promise<AuctionsBidder | null>;
}

export interface AuctionsSignInDetailsWriter {
  save(subjectId: string, details: AuctionsSignInDetails): Promise<void>;
}
