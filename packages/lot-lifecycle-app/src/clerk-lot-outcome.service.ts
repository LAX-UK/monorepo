import type { IAntiShillingGuard } from "@auction/persistence/interfaces";
import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import { moneyGte } from "@auction/validators";
import type { LotCloseOutcome } from "./lot-lifecycle-types.js";
import type {
  ClerkOutcomeOptions,
  ILifecycleDomainEventSink,
  ILotLifecycleNotifications,
  ILotLifecycleTransitionRecorder,
} from "./ports.js";

export class ClerkLotOutcomeService {
  constructor(
    private readonly repos: IRepositoryFactory,
    private readonly notifications: ILotLifecycleNotifications,
    private readonly antiShillingGuard: IAntiShillingGuard | null = null,
    private readonly domainEventSink: ILifecycleDomainEventSink | null = null,
    private readonly lotLifecycleRecording: ILotLifecycleTransitionRecorder | null = null,
    /** Used only when voiding without a transition recorder (discouraged in production). */
    private readonly fallbackVoidEventProducer: string | null = null,
  ) {}

  /** Same settlement rules as timed close, but ignores the auction clock (clerk hammer). */
  async finalizeActiveLotFromClerkHammer(
    lotId: string,
    options: ClerkOutcomeOptions = {},
  ): Promise<{ winnerId: string | null; voided: boolean } | null> {
    const lots = this.repos.root.lot;
    const a = await lots.findById(lotId);
    if (!a || a.status !== "active") return null;
    const outcome = await this.runFinalizeLotTransaction(a, new Date(), true, options);
    if (!outcome) return null;
    await this.notifications.notifyBiddersAfterLotClose(a, outcome);
    return { winnerId: outcome.winnerId, voided: outcome.voided };
  }

  /** Clerk declares no sale: end the active lot without a winner (reserve not met / passed). */
  async noSaleEndActiveLotFromClerk(
    lotId: string,
    options: ClerkOutcomeOptions = {},
  ): Promise<boolean> {
    const lots = this.repos.root.lot;
    const a = await lots.findById(lotId);
    if (!a || a.status !== "active") return false;
    const ok = await this.repos.runInTransaction(async ({ lot, bid }, tx) => {
      const row = await lot.findByIdForUpdate(lotId);
      if (!row || row.status !== "active") return false;
      await bid.clearWinningBid(lotId);
      await lot.updateStatus(lotId, "ended");
      if (this.lotLifecycleRecording) {
        await this.lotLifecycleRecording.recordEnded(tx, {
          lot: row,
          payload: {
            outcome: "no_sale",
            winnerId: null,
            saleId: row.saleId,
            trigger: "clerk_no_sale",
          },
        });
      }
      await this.notifications.stageLotCloseNotificationsInTransaction({
        lot: row,
        winnerId: null,
        bid,
        tx,
      });
      await options.inOutcomeTransaction?.(tx);
      return true;
    });
    if (!ok) return false;
    const bids = this.repos.root.bid;
    const hadBids = (await bids.listForLotSettlement(lotId, 1)).length > 0;
    await this.notifications.notifyBiddersAfterLotClose(a, {
      lotId,
      winnerId: null,
      voided: false,
      winningBid: null,
      trigger: "clerk_no_sale",
      hadBids,
    });
    return true;
  }

  /** Finalize all still-active lots on a sale (e.g. when saleroom session closes). */
  async finalizeActiveLotsPastEnd(
    saleId: string,
    now: Date = new Date(),
    options: ClerkOutcomeOptions = {},
  ): Promise<number> {
    const lots = this.repos.root.lot;
    const saleLots = await lots.findBySaleId(saleId);
    let closed = 0;
    for (const a of saleLots) {
      if (a.status !== "active") continue;
      const outcome = await this.runFinalizeLotTransaction(a, now, true, options);
      if (outcome) {
        closed += 1;
        await this.notifications.notifyBiddersAfterLotClose(a, outcome);
      }
    }
    return closed;
  }

  /** Timed close settlement when end time has passed (respects auction clock). */
  async finalizeTimedLotEnding(a: Lot, now: Date): Promise<LotCloseOutcome | null> {
    const outcome = await this.runFinalizeLotTransaction(a, now, false);
    if (!outcome) return null;
    await this.notifications.notifyBiddersAfterLotClose(a, outcome);
    return outcome;
  }

  async runFinalizeLotTransaction(
    a: Lot,
    now: Date,
    ignoreEndTime: boolean,
    options: ClerkOutcomeOptions = {},
  ): Promise<LotCloseOutcome | null> {
    return this.repos.runInTransaction(async ({ lot, bid }, tx) => {
      const row = await lot.findByIdForUpdate(a.id);
      if (!row || row.status !== "active") {
        return null;
      }
      if (!ignoreEndTime && row.endTime > now) {
        return null;
      }
      const bidsList = await bid.listForLotSettlement(row.id, 10_000);
      const ordered =
        row.auctionType === "dutch"
          ? [...bidsList].sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime())
          : bidsList;

      const meetsReserve = (b: Bid) =>
        !row.reservePrice || row.reservePrice === "" || moneyGte(b.amount, row.reservePrice);

      const reserveMet = ordered.filter((b) =>
        Boolean(b.placedByUserId && b.buyerLegalEntityId && meetsReserve(b)),
      );

      let chosen: Bid | undefined;
      if (reserveMet.length === 0) {
        chosen = undefined;
      } else if (!this.antiShillingGuard) {
        chosen = reserveMet[0];
      } else {
        const sqlEligible = await bid.findEligibleBidsForLotClose(row.id, {
          sellerLegalEntityId: row.sellerLegalEntityId ?? null,
          reservePrice: row.reservePrice ?? null,
          sort: row.auctionType === "dutch" ? "dutch" : "english",
        });
        chosen = sqlEligible[0];
      }

      let winnerId: string | null = null;
      let voided = false;
      // The lot as settled: its winner and price are the hammer's. The price differs from the stored
      // one when the leading bid was skipped (e.g. a suspended bidder) and the next bid took the lot.
      let settledLot: Lot = row;

      if (chosen?.placedByUserId && chosen.buyerLegalEntityId) {
        await lot.setWinner(row.id, chosen.placedByUserId, chosen.buyerLegalEntityId);
        winnerId = chosen.placedByUserId;
        settledLot = {
          ...row,
          winnerId: chosen.placedByUserId,
          buyerLegalEntityId: chosen.buyerLegalEntityId,
        };
        if (
          !(moneyGte(row.currentPrice, chosen.amount) && moneyGte(chosen.amount, row.currentPrice))
        ) {
          await lot.updateCurrentPrice(row.id, chosen.amount);
          settledLot = { ...settledLot, currentPrice: chosen.amount };
        }
        if (!chosen.isWinning) {
          await bid.markWinningBid(row.id, chosen.id);
        }
      } else if (reserveMet.length > 0 && this.antiShillingGuard && !chosen) {
        await lot.voidLotAntiShillingClose(row.id);
        voided = true;
        if (this.lotLifecycleRecording) {
          await this.lotLifecycleRecording.recordVoided(tx, row, "no_valid_winner");
        } else if (this.domainEventSink && this.fallbackVoidEventProducer) {
          await this.domainEventSink.withTx(tx).publish({
            aggregateType: "lot",
            aggregateId: row.id,
            eventType: "lot.voided",
            payload: { reason: "no_valid_winner", lotId: row.id },
            actorUserId: null,
            actingLegalEntityId: row.sellerLegalEntityId ?? null,
            schemaVersion: 1,
            producer: this.fallbackVoidEventProducer,
          });
        }
      }

      if (!voided) {
        if (!winnerId) {
          await bid.clearWinningBid(row.id);
        }
        await lot.updateStatus(row.id, "ended");
        if (this.lotLifecycleRecording) {
          await this.lotLifecycleRecording.recordEnded(tx, {
            lot: row,
            payload: {
              outcome: winnerId ? "sold" : "no_sale",
              winnerId,
              saleId: row.saleId,
              trigger: options.recordTrigger ?? (ignoreEndTime ? "clerk_hammer" : "timed"),
              hammerPrice: chosen?.amount ?? null,
            },
          });
        }
        await this.notifications.stageLotCloseNotificationsInTransaction({
          lot: settledLot,
          winnerId,
          bid,
          tx,
        });
      }
      await options.inOutcomeTransaction?.(tx);
      return {
        lotId: row.id,
        winnerId,
        voided,
        winningBid: chosen ?? null,
        trigger: ignoreEndTime ? "clerk_hammer" : "timed",
        hadBids: bidsList.length > 0,
      };
    });
  }
}
