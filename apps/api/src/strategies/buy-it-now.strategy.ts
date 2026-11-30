import { amountRefusedError, leadingRefusalForBid } from "@auction/bidding-runtime";
import { hasConfiguredReserve } from "@auction/domain";
import type { Bid, Lot, NewBid } from "@auction/types";
import { moneyGte } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import { BidError } from "../lib/errors.js";
import {
  bidAmountBelowMinimum,
  lotMinIncrementMoney,
  minBidAmountMoney,
} from "../services/bid/bid-money.js";
import type { BidPolicyConfig } from "../services/bid/bid-policy.js";
import type {
  EarlyCloseResolution,
  ILotStrategy,
  ValidateBidContext,
} from "../services/interfaces/auction-strategy.js";
import { determineHighestBid } from "./highest-bid-winner.js";

export class BuyItNowAuctionStrategy implements ILotStrategy {
  validateBid(lot: Lot, bid: NewBid, ctx?: ValidateBidContext): Result<void, BidError> {
    if (
      bid.buyerLegalEntityId && lot.sellerLegalEntityId
        ? bid.buyerLegalEntityId === lot.sellerLegalEntityId
        : bid.bidderId === lot.sellerId
    ) {
      return err(new BidError("Seller cannot bid on own lot", 400, "seller_cannot_bid"));
    }
    const buyNow = lot.buyNowPrice?.trim();
    if (buyNow && moneyGte(String(bid.amount), buyNow)) {
      return ok(undefined);
    }
    const leading = leadingRefusalForBid(bid, ctx);
    if (leading) return err(new BidError(leading.message, 400, leading.code));
    const inc = lotMinIncrementMoney(lot);
    if (bidAmountBelowMinimum(bid.amount, lot.currentPrice, inc)) {
      return err(
        amountRefusedError(
          `Bid must be at least ${minBidAmountMoney(lot.currentPrice, inc)}`,
          lot,
          ctx?.seenNextBid,
        ),
      );
    }
    return ok(undefined);
  }

  getNextPrice(lot: Lot, currentBidAmount: number): number {
    const buyNow = lot.buyNowPrice ? Number(lot.buyNowPrice) : null;
    if (buyNow !== null && currentBidAmount >= buyNow) {
      return buyNow;
    }
    return Math.max(Number(lot.currentPrice), currentBidAmount);
  }

  shouldExtendTime(lot: Lot, bid: NewBid, policy: BidPolicyConfig): boolean {
    const buyNow = lot.buyNowPrice ? Number(lot.buyNowPrice) : null;
    if (buyNow !== null && bid.amount >= buyNow) return false;
    const msRemaining = lot.endTime.getTime() - Date.now();
    return msRemaining > 0 && msRemaining < policy.antiSnipingWindowMs;
  }

  validateSelfServiceAllowed(_lot: Lot, _englishOnlyAuctions: boolean): Result<void, BidError> {
    return ok(undefined);
  }

  resolveEarlyClose(
    lot: Lot,
    lastBid: Bid,
    ctx: { buyerLegalEntityId: string },
  ): EarlyCloseResolution | null {
    const buyNow = lot.buyNowPrice?.trim();
    if (!buyNow || buyNow === "" || !moneyGte(lastBid.amount, buyNow)) {
      return null;
    }
    const reserve = lot.reservePrice?.trim();
    if (reserve && hasConfiguredReserve(reserve) && !moneyGte(lastBid.amount, reserve)) {
      return null;
    }
    const winnerUserId = lastBid.placedByUserId ?? lastBid.bidderId;
    const winnerLegalEntityId = lastBid.buyerLegalEntityId ?? ctx.buyerLegalEntityId;
    if (!winnerUserId || !winnerLegalEntityId) return null;
    return {
      endedEarly: true,
      winnerUserId,
      winnerLegalEntityId,
      hammerPrice: lastBid.amount,
    };
  }

  determineWinner(_lot: Lot, bids: Bid[]): Bid | null {
    return determineHighestBid(bids);
  }
}
