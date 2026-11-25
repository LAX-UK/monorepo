import type {
  IAbsenteeBidRepository,
  IBidRepository,
  ILotRepository,
} from "@auction/persistence/interfaces";

export type AdminLotDetailMetrics = {
  currentHammer: string | null;
  startingPrice: string | null;
  estimateLow: string | null;
  estimateHigh: string | null;
  reservePrice: string | null;
  bidCount: number;
  /** Bidders who have bid, plus those holding a maximum that waits for the lot to open. */
  uniqueBidders: number;
  /** Maximums left on the lot that are waiting for it to open. */
  scheduledMaximums: number;
  reserveMet: boolean | null;
  /** Public lot page views; null until analytics aggregate ships — see apps/web/src/lib/admin/README-lot-page-views.md */
  pageViewCount: number | null;
};

export interface IAdminLotDetailMetricsService {
  getMetrics(lotId: string): Promise<AdminLotDetailMetrics | null>;
}

export class AdminLotDetailMetricsService implements IAdminLotDetailMetricsService {
  constructor(
    private readonly lotRepo: ILotRepository,
    private readonly bidRepo: IBidRepository,
    private readonly absenteeBids: Pick<IAbsenteeBidRepository, "listScheduledForLot">,
  ) {}

  async getMetrics(lotId: string): Promise<AdminLotDetailMetrics | null> {
    const lot = await this.lotRepo.findById(lotId);
    if (!lot) return null;

    const [bidCount, bidderIds, scheduled] = await Promise.all([
      this.bidRepo.countForLot(lotId),
      this.bidRepo.listDistinctBidderIds(lotId),
      this.absenteeBids.listScheduledForLot(lotId),
    ]);
    const bidders = new Set([...bidderIds, ...scheduled.map((row) => row.userId)]);

    const reserve = lot.reservePrice?.trim() || null;
    let reserveMet: boolean | null = null;
    if (reserve && bidCount > 0) {
      const current = Number.parseFloat(lot.currentPrice);
      const reserveNum = Number.parseFloat(reserve);
      reserveMet = !Number.isNaN(current) && !Number.isNaN(reserveNum) && current >= reserveNum;
    }

    const estimate = lot.marketingDetails?.estimate;

    return {
      currentHammer: lot.currentPrice ?? null,
      startingPrice: lot.startingPrice ?? null,
      estimateLow: estimate?.low ?? null,
      estimateHigh: estimate?.high ?? null,
      reservePrice: reserve,
      bidCount,
      uniqueBidders: bidders.size,
      scheduledMaximums: scheduled.length,
      reserveMet,
      pageViewCount: null,
    };
  }
}
