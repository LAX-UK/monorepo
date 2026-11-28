export interface IAtgSaleLinkWriter {
  /**
   * Saves, or with null clears, the sale's page on the White Label, creating the link row when
   * missing. Allowed in every state: the page is needed most once the auction is live.
   */
  saveWhiteLabelUrl(
    saleId: string,
    url: string | null,
    actorUserId: string,
    at: Date,
  ): Promise<void>;
}
