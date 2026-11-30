/** An account a bid was placed for: the person and the legal entity they bid as. */
export type BidderAccountRef = { userId: string; legalEntityId: string };

/** A bidder account with the paddle it holds in a sale. */
export type BidderPaddleRow = BidderAccountRef & { paddleNumber: number };

/** Reads the paddles bidders hold in a sale, for labelling their bids. */
export interface IBidderPaddleReader {
  /**
   * The paddle each of `bidders` holds in `saleId`, in one read. A bidder without a paddle in that
   * sale has no row.
   */
  paddlesForBidders(
    saleId: string,
    bidders: readonly BidderAccountRef[],
  ): Promise<readonly BidderPaddleRow[]>;
}
