import type { IAbsenteeBidRepository, IRepositoryFactory } from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import { type ScheduledMaximum, toScheduledMaximum } from "./interfaces/scheduled-maximum.js";

type BidWithLotRow = { bid: Bid; lot: Lot | null };
export type ScheduledMaximumWithLotRow = { maximum: ScheduledMaximum; lot: Lot | null };

type ScheduledMaximumReader = Pick<
  IAbsenteeBidRepository,
  "listScheduledForBidder" | "listScheduledForBuyerAccount"
>;

/** The latest bids a list reads; the same for a person and for an account. */
const BIDS_LIMIT = 200;

/** SRP: read models for dashboard views that join bids + lots.
 */
export class DashboardQueryService {
  constructor(
    private readonly repos: IRepositoryFactory,
    private readonly scheduledMaximums: ScheduledMaximumReader,
  ) {}

  async listBidsWithLotsForBidder(bidderId: string): Promise<BidWithLotRow[]> {
    const bids = await this.repos.root.bid.listForBidder(bidderId, BIDS_LIMIT);
    return this.withLots(bids);
  }

  /** Bids placed for a buyer account; `bidderId` narrows to one member's, `saleId` to one sale. */
  async listBidsWithLotsForBuyerAccount(
    buyerLegalEntityId: string,
    bidderId: string | null,
    saleId?: string,
  ): Promise<BidWithLotRow[]> {
    const bids = await this.repos.root.bid.listForBuyerAccount(
      buyerLegalEntityId,
      bidderId,
      BIDS_LIMIT,
      saleId,
    );
    return this.withLots(bids);
  }

  /** The maximums a person left on lots that have not opened yet, across their accounts. */
  async listScheduledMaximumsWithLotsForBidder(
    userId: string,
  ): Promise<ScheduledMaximumWithLotRow[]> {
    const rows = await this.scheduledMaximums.listScheduledForBidder(userId, BIDS_LIMIT);
    return this.withMaximumLots(rows.map(toScheduledMaximum));
  }

  /** Maximums left for a buyer account; `userId` narrows to one member's, `saleId` to one sale. */
  async listScheduledMaximumsWithLotsForBuyerAccount(
    buyerLegalEntityId: string,
    userId: string | null,
    saleId?: string,
  ): Promise<ScheduledMaximumWithLotRow[]> {
    const rows = await this.scheduledMaximums.listScheduledForBuyerAccount(
      buyerLegalEntityId,
      userId,
      BIDS_LIMIT,
      saleId,
    );
    return this.withMaximumLots(rows.map(toScheduledMaximum));
  }

  private async withMaximumLots(
    maximums: ScheduledMaximum[],
  ): Promise<ScheduledMaximumWithLotRow[]> {
    const lotRows = await this.repos.root.lot.findByIds([...new Set(maximums.map((m) => m.lotId))]);
    const lotMap = new Map(lotRows.map((l) => [l.id, l]));
    return maximums.map((maximum) => ({ maximum, lot: lotMap.get(maximum.lotId) ?? null }));
  }

  private async withLots(bids: Bid[]): Promise<BidWithLotRow[]> {
    const lotIds = [...new Set(bids.map((b) => b.lotId))];
    const lotRows = await this.repos.root.lot.findByIds(lotIds);
    const lotMap = new Map(lotRows.map((l) => [l.id, l]));
    return bids.map((b) => ({ bid: b, lot: lotMap.get(b.lotId) ?? null }));
  }
}
