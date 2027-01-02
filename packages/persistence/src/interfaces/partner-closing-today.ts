/** One lot a person watches in a partner-platform sale whose first lot closes soon. */
export type PartnerClosingTodayWatch = {
  userId: string;
  saleId: string;
  lotId: string;
  /** The sale's page on the partner's site as staff entered it; null when none is set. */
  partnerSaleUrl: string | null;
};

export interface IPartnerClosingTodayReader {
  /**
   * Watched lots that are still open, in publicly listed timed partner sales whose first lot
   * closes after `now` and by `until`. People already emailed about a lot of a sale are left out
   * of that sale altogether: it is one email per person per sale.
   */
  listWatches(now: Date, until: Date): Promise<PartnerClosingTodayWatch[]>;
}
