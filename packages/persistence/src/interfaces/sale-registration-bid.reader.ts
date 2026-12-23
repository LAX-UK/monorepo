export type SaleRegistrationBidRow = {
  status: string;
  bidLimit: string | null;
  /** How the registration came to exist; `automatic` rows were made for a bidder who asked for nothing. */
  origin?: "requested" | "desk" | "automatic";
};

export interface ISaleRegistrationBidReader {
  findRegistration(
    saleId: string,
    userId: string,
    buyerLegalEntityId: string,
  ): Promise<SaleRegistrationBidRow | null>;
}
