import type { LotStatus } from "@auction/types";

/** The few lot facts a sale's results are computed from. */
export type SaleResultLotRow = {
  id: string;
  saleId: string;
  lotNumber: number | null;
  title: string;
  /** The lot's pictures, as stored. */
  images: string[];
  status: LotStatus;
  currentPrice: string;
  /** The lot's own premium; `null` when it uses the sale's. */
  buyerPremiumRate: string | null;
  hasWinner: boolean;
  /** The winner did not pay and the lot is being offered on: no result to publish yet. */
  resultPending: boolean;
  endTime: Date;
  extendedUntil: Date | null;
};

/** Narrow read port for public sale results (one query, no media or categories). */
export interface ISaleResultLotsReader {
  /** Every undeleted lot of the given sales; sales without lots are absent from the map. */
  listBySaleIds(saleIds: string[]): Promise<Map<string, SaleResultLotRow[]>>;
}
