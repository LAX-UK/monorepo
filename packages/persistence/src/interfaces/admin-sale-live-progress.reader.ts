/** How live sales are going: one batched read for a set of sales. */

export type SaleLiveProgressRow = {
  saleId: string;
  /** Lots in the sale that are not deleted. */
  lotsTotal: number;
  /** The earliest closing time among lots that have not closed; null when all have. */
  nextLotClosesAt: Date | null;
  /** The number of the lot that closes next (the one closing now once lots have started to close). */
  nextLotNumber: number | null;
  /** Lots that have closed, sold or not. */
  lotsClosed: number;
  lotsSold: number;
  /** Hammer so far in whole pence. */
  hammerPence: number;
  bids: number;
  /** Approved bidders registered for the sale. */
  bidders: number;
};

export interface IAdminSaleLiveProgressReader {
  readProgress(saleIds: readonly string[]): Promise<Map<string, SaleLiveProgressRow>>;
}
