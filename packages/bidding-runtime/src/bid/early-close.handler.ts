import type { Database } from "@auction/db";
import type { ILotRepository, ISaleModeLookup } from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import { saleModeEndsManually } from "@auction/validators";
import type { ILotEarlyCloseLifecycleRecorder, ILotStrategy } from "../ports.js";

export type EarlyCloseOutcome = {
  endedEarly: true;
  winnerUserId: string;
  winnerLegalEntityId: string;
  hammerPrice: string;
};

export class EarlyCloseHandler {
  constructor(
    private readonly lotLifecycleRecording: ILotEarlyCloseLifecycleRecorder | null,
    private readonly saleModeLookup: ISaleModeLookup | null = null,
  ) {}

  async tryEarlyClose(params: {
    strategy: ILotStrategy;
    lots: ILotRepository;
    lotRow: Lot;
    lastBid: Bid;
    buyerLegalEntityId: string;
    placedByUserId: string;
    tx: Database;
  }): Promise<EarlyCloseOutcome | null> {
    const result = params.strategy.resolveEarlyClose?.(params.lotRow, params.lastBid, {
      buyerLegalEntityId: params.buyerLegalEntityId,
    });
    if (!result?.endedEarly) return null;
    // Lots in an onsite or hybrid sale sell at the hammer, so a bid never closes one early. The
    // sale is looked up only for a bid that would close the lot (Buy now, Dutch), on the same
    // transaction as the bid. English bids never look it up, and a failed lookup only affects
    // a bid that would have closed the lot.
    if (await this.endsAtTheHammer(params.lotRow, params.tx)) return null;

    await params.lots.setWinner(params.lotRow.id, result.winnerUserId, result.winnerLegalEntityId);
    await params.lots.updateStatus(params.lotRow.id, "ended");

    if (this.lotLifecycleRecording) {
      await this.lotLifecycleRecording.recordEnded(params.tx, {
        lot: {
          id: params.lotRow.id,
          status: "ended",
          saleId: params.lotRow.saleId,
          sellerLegalEntityId: params.lotRow.sellerLegalEntityId,
        },
        payload: {
          outcome: "sold",
          winnerId: result.winnerUserId,
          saleId: params.lotRow.saleId,
          trigger: "early_close",
          hammerPrice: result.hammerPrice,
        },
        actorUserId: params.placedByUserId,
      });
    }

    return {
      endedEarly: true,
      winnerUserId: result.winnerUserId,
      winnerLegalEntityId: result.winnerLegalEntityId,
      hammerPrice: result.hammerPrice,
    };
  }

  private async endsAtTheHammer(lot: Pick<Lot, "id" | "saleId">, tx: Database): Promise<boolean> {
    if (!this.saleModeLookup || lot.saleId == null) return false;
    const mode = await this.saleModeLookup.findSaleModeForLot(lot.id, tx);
    return mode != null && saleModeEndsManually(mode);
  }
}
