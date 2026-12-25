/**
 * Records, once, that an invoice was held back because the lot's hammer is above its bid ceiling
 * (bid limits design, "Defence in depth for finance").
 */
export interface IInvoiceRefusalRecorder {
  /**
   * Writes the `bid.invoice_refused_above_ceiling` event unless one already stands for this lot at
   * this hammer and ceiling. `true` when it wrote one, `false` when the event was already there, so
   * a job that retries every few minutes leaves one event, however many processes run it.
   */
  recordAboveCeiling(input: {
    lotId: string;
    /** Money in pounds, two decimals. */
    hammer: string;
    ceiling: string;
    buyerLegalEntityId: string | null;
  }): Promise<boolean>;
}
