export interface IAtgSaleroomLinkWriter {
  /**
   * Saves, or clears with null, the sale's page on the-saleroom, creating the link row when
   * missing. The address is already validated; it can change in any ATG state because ATG never
   * reads it. Who changed it goes to the audit log, not the row.
   */
  saveSaleroomUrl(saleId: string, url: string | null, at: Date): Promise<void>;
}
