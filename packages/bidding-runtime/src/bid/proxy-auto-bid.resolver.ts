import type { Database } from "@auction/db";
import type { IAntiShillingGuard, IBidRepository } from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import { parseMoneyToMinorUnits } from "@auction/validators";
import { Counter } from "prom-client";
import type { BidError } from "../bid-error.js";
import { effectiveBidderStepMoney, moneyStringGtCurrent, settleProxyPrice } from "../bid-money.js";
import type { IDomainEventSink, INotificationSender } from "../ports.js";
import { clampStatesToCeiling } from "./proxy-ceiling.js";
import type { IStandingBidEligibilityValidator } from "./standing-bid-eligibility.validator.js";

function isTransientStandingRevalidation(error: BidError): boolean {
  return error.code === "standing_bid_revalidation_failed" || error.status === 503;
}

const proxyCancelNotifyFailedTotal = new Counter({
  name: "proxy_cancel_notify_failed_total",
  help: "Failed proxy auto-bid cancellation notifications",
});

export type BidderCeilingState = {
  bidderId: string;
  buyerLegalEntityId: string;
  ceiling: string;
  autoBidStepAmount: string | null;
  /** When this bidder's current ceiling was set; an earlier ceiling wins a tie. */
  ceilingSetAt: Date | null;
};

export type ProxyCancelNotification = {
  lotId: string;
  bidderUserId: string;
  reason: string;
};

export class ProxyAutoBidResolver {
  constructor(
    private readonly antiShillingGuard: IAntiShillingGuard | null,
    private readonly notifications: INotificationSender,
    private readonly domainEventSink: IDomainEventSink | null,
    private readonly standingBidValidator: IStandingBidEligibilityValidator | null = null,
  ) {}

  async resolve(
    bids: IBidRepository,
    lotId: string,
    lot: Lot,
    initialBid: Bid,
    tx: Database,
    pendingProxyCancels: ProxyCancelNotification[],
    /** The lot's effective bid ceiling: an answer is never above it. `null` for no ceiling. */
    ceiling: string | null = null,
  ): Promise<Bid> {
    const initialBidderId = initialBid.placedByUserId ?? initialBid.bidderId ?? null;
    if (!initialBidderId) return initialBid;

    let states = await bids.listBidderCeilingStates(lotId);
    states = await this.filterIneligibleStates(states, lotId, lot, bids, tx, pendingProxyCancels);
    if (states.length === 0) return initialBid;

    // The stored maximums stay as the bidders set them; only ranking and settling use the clamp.
    const stored = new Map(states.map((s) => [s.bidderId, s.ceiling]));
    const ranked = clampStatesToCeiling(states, ceiling);
    const sorted = [...ranked].sort((a, b) => {
      const aCeiling = parseMoneyToMinorUnits(a.ceiling);
      const bCeiling = parseMoneyToMinorUnits(b.ceiling);
      if (bCeiling !== aCeiling) {
        return bCeiling > aCeiling ? 1 : -1;
      }
      const aTime = a.ceilingSetAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bTime = b.ceilingSetAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });

    const winner = sorted[0];
    if (!winner) return initialBid;

    const runnerUp = sorted.find((s) => s.bidderId !== winner.bidderId) ?? null;
    const winnerStep = effectiveBidderStepMoney(lot, winner.autoBidStepAmount);
    const settlePrice = settleProxyPrice({
      winnerCeiling: winner.ceiling,
      runnerUpCeiling: runnerUp?.ceiling ?? null,
      winnerStep,
      reservePrice: lot.reservePrice,
    });

    // The standing leader answers an equal bid at that amount (the earlier maximum keeps the
    // lead), so a rival's bid is not the end of the matter when the price does not move.
    // `!settlePrice` is checked first on purpose: with no settle price the winner's ceiling is
    // below the initial bid, so the initial bidder cannot have been out-ranked and nothing
    // answers. Otherwise, when the winner is not the initial bidder, settlePrice is at least the
    // initial bid's amount (the winner's ceiling beats the initial bid's), so the answer never
    // lands below the bid it answers.
    const leaderMustAnswer = winner.bidderId !== initialBidderId;
    if (!settlePrice) return initialBid;
    if (!leaderMustAnswer && !moneyStringGtCurrent(settlePrice, initialBid.amount)) {
      return initialBid;
    }

    const proxyChannel = initialBid.placedVia ?? "web";

    return bids.create({
      lotId,
      placedByUserId: winner.bidderId,
      buyerLegalEntityId: winner.buyerLegalEntityId,
      amount: settlePrice,
      isWinning: false,
      isAutoBid: true,
      maxAutoBidAmount: stored.get(winner.bidderId) ?? winner.ceiling,
      maxAutoBidSetAt: winner.ceilingSetAt,
      autoBidStepAmount: winnerStep,
      placedVia: proxyChannel,
      telephoneBookingId: null,
    });
  }

  async cancelViolatingProxyBids(
    lotId: string,
    lotRow: Lot,
    bids: IBidRepository,
    tx: Database,
    pendingProxyCancels: ProxyCancelNotification[],
  ): Promise<void> {
    const states = await bids.listBidderCeilingStates(lotId);
    await this.filterIneligibleStates(states, lotId, lotRow, bids, tx, pendingProxyCancels);
  }

  async flushPendingProxyCancels(pending: ProxyCancelNotification[]): Promise<void> {
    for (const item of pending) {
      await this.notifyProxyCancelledSafe(item.lotId, item.bidderUserId, item.reason);
    }
  }

  private queueProxyCancelled(
    lotId: string,
    bidderUserId: string,
    reason: string,
    pending: ProxyCancelNotification[],
  ): void {
    pending.push({ lotId, bidderUserId, reason });
  }

  private async cancelProxy(
    state: BidderCeilingState,
    lotId: string,
    reason: string,
    bids: IBidRepository,
    tx: Database,
    pendingProxyCancels: ProxyCancelNotification[],
  ): Promise<void> {
    if (!(await bids.bidderHasProxyMaxOnLot(lotId, state.bidderId))) return;
    await bids.clearProxyAutoBidForBidderOnLot(lotId, state.bidderId);
    this.queueProxyCancelled(lotId, state.bidderId, reason, pendingProxyCancels);
    if (this.domainEventSink) {
      await this.domainEventSink.withTx(tx).publish({
        aggregateType: "lot",
        aggregateId: lotId,
        eventType: "bid.proxy_cancelled",
        payload: {
          lotId,
          bidderUserId: state.bidderId,
          buyerLegalEntityId: state.buyerLegalEntityId,
          reason,
        },
        actorUserId: null,
      });
    }
  }

  private async filterIneligibleStates(
    states: BidderCeilingState[],
    lotId: string,
    lot: Lot,
    bids: IBidRepository,
    tx: Database,
    pendingProxyCancels: ProxyCancelNotification[],
  ): Promise<BidderCeilingState[]> {
    const kept: BidderCeilingState[] = [];
    for (const s of states) {
      const eligibilityResult = this.standingBidValidator
        ? await this.standingBidValidator.validate(lotId, s)
        : null;
      if (eligibilityResult?.isErr()) {
        if (isTransientStandingRevalidation(eligibilityResult.error)) {
          throw eligibilityResult.error;
        }
        await this.cancelProxy(
          s,
          lotId,
          eligibilityResult.error.code ?? "standing_bid_ineligible",
          bids,
          tx,
          pendingProxyCancels,
        );
        continue;
      }
      const shill = this.antiShillingGuard
        ? await this.antiShillingGuard.violatesAntiShilling({
            bidderUserId: s.bidderId,
            buyerLegalEntityId: s.buyerLegalEntityId,
            lot,
          })
        : false;
      if (shill) {
        await this.cancelProxy(s, lotId, "anti_shilling_violation", bids, tx, pendingProxyCancels);
        continue;
      }
      kept.push(s);
    }
    return kept;
  }

  private async notifyProxyCancelledSafe(
    lotId: string,
    bidderUserId: string,
    reason: string,
  ): Promise<void> {
    try {
      await this.notifications.notifyProxyCancelled(lotId, bidderUserId, reason);
    } catch (err) {
      proxyCancelNotifyFailedTotal.inc();
      console.error("[ProxyAutoBidResolver] notifyProxyCancelled failed", {
        lotId,
        bidderUserId,
        reason,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
