import type {
  IBidAmountGuard,
  IBidPlacementLimitGuard,
  IBidPrePlacementCheck,
  ISalePaddleEnsurer,
} from "@auction/bidding-runtime";
import {
  LEADING_FOR_OTHER_ACCOUNT_CODE,
  LEADING_FOR_OTHER_ACCOUNT_MESSAGE,
  bidLeadership,
  bidParty,
  isLeadingAs,
} from "@auction/domain";
import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import {
  listAllowedAutoBidSteps,
  numberToMinorUnits,
  parseMoneyToMinorUnits,
  validateAutoBidStepAmount,
} from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import { BidError } from "../lib/errors.js";
import {
  lotMinIncrementMoney,
  minBidAmountMoney,
  moneyStringGtCurrent,
  numberToMoneyString,
  settleProxyPrice,
} from "./bid/bid-money.js";
import type { IBidPlacer, IBidPlacerWithIdempotency } from "./interfaces/place-bid.js";
import type { NotificationService } from "./notification.service.js";

function minNextBidAmountMoney(lot: Lot): string {
  const increment = lotMinIncrementMoney(lot);
  return minBidAmountMoney(lot.currentPrice, increment);
}

export type AutoBidSettings = {
  maxAutoBidAmount: string;
  autoBidStepAmount: string | null;
  isActive: boolean;
};

export type AutoBidServiceOptions = {
  repos: IRepositoryFactory;
  bidPlacer: IBidPlacer;
  bidPlacerWithIdempotency?: IBidPlacerWithIdempotency;
  /**
   * The checks a new bid passes before its transaction (sale mode, bidding gates and limits, the
   * buying organisation's standing); wire the one the bid placer uses. A raise that only saves
   * settings places no bid, so it must pass them here.
   */
  prePlacement: IBidPrePlacementCheck | null;
  notifications?: NotificationService | null;
  /** The locked bidding-limit check a bid runs; wire the one the bid placer uses. */
  limitGuard?: IBidPlacementLimitGuard | null;
  /** The ceiling and large-bid confirmation a maximum saved without a new bid still passes. */
  amountGuard?: IBidAmountGuard | null;
  /** Schedules the bidder's sale paddle when a maximum is saved without a new bid. */
  paddles?: ISalePaddleEnsurer | null;
};

export class AutoBidService {
  constructor(private readonly opts: AutoBidServiceOptions) {}

  async getAutoBid(input: {
    lotId: string;
    placedByUserId: string;
  }): Promise<Result<AutoBidSettings | null, BidError>> {
    const lot = await this.opts.repos.root.lot.findById(input.lotId);
    if (!lot) return err(new BidError("Lot not found", 404));
    const settings = await this.opts.repos.root.bid.findProxySettingsForBidderOnLot(
      input.lotId,
      input.placedByUserId,
    );
    if (!settings) return ok(null);
    return ok({
      maxAutoBidAmount: settings.maxAutoBidAmount,
      autoBidStepAmount: settings.autoBidStepAmount,
      isActive: true,
    });
  }

  async setAutoBid(input: {
    lotId: string;
    placedByUserId: string;
    buyerLegalEntityId: string;
    maxAutoBidAmount: number;
    autoBidStepAmount: number;
    idempotencyKey?: string;
    /** The confirmation token sent back after a large maximum was flagged. */
    largeBidConfirmation?: string | undefined;
  }): Promise<Result<Bid | AutoBidSettings, BidError>> {
    const guardFields = {
      amountChannel: "auto_bid" as const,
      ...(input.largeBidConfirmation ? { largeBidConfirmation: input.largeBidConfirmation } : {}),
    };
    const lot = await this.opts.repos.root.lot.findById(input.lotId);
    if (!lot) return err(new BidError("Lot not found", 404));
    if (lot.status !== "active") {
      return err(new BidError("Lot is not accepting bids", 400));
    }
    if (lot.auctionType !== "english" && lot.auctionType !== "buy_it_now") {
      return err(new BidError("Auto-bid is only available on English and buy-it-now lots", 400));
    }
    if (lot.autoBidEnabled === false) {
      return err(new BidError("Auto-bid is not enabled for this lot", 403, "auto_bid_disabled"));
    }

    const stepErr = validateAutoBidStepAmount(
      {
        autoBidEnabled: lot.autoBidEnabled ?? true,
        minBidIncrement: lot.minBidIncrement,
        autoBidStepMin: lot.autoBidStepMin ?? null,
        autoBidStepMax: lot.autoBidStepMax ?? null,
        autoBidStepPresets: lot.autoBidStepPresets ?? null,
      },
      input.autoBidStepAmount,
    );
    if (stepErr) {
      return err(new BidError(stepErr, 400, "auto_bid_step_invalid"));
    }

    const minNextMoney = minNextBidAmountMoney(lot);
    const maxMinor = numberToMinorUnits(input.maxAutoBidAmount);
    const minNextMinor = parseMoneyToMinorUnits(minNextMoney);
    if (maxMinor < minNextMinor) {
      return err(
        new BidError(`Max auto-bid must be at least ${minNextMoney} (next minimum bid)`, 400),
      );
    }

    if (this.opts.prePlacement) {
      const preCheck = await this.opts.prePlacement.validate({
        placedByUserId: input.placedByUserId,
        buyerLegalEntityId: input.buyerLegalEntityId,
        lotId: input.lotId,
        amount: Number.parseFloat(minNextMoney),
        maxAutoBidAmount: input.maxAutoBidAmount,
        autoBidStepAmount: input.autoBidStepAmount,
        placement: { placedVia: "web" },
        ...guardFields,
      });
      if (preCheck.isErr()) return err(preCheck.error);
    }

    const winning = await this.opts.repos.root.bid.findWinningBid(input.lotId);
    const maxStr = numberToMoneyString(input.maxAutoBidAmount);
    const stepStr = numberToMoneyString(input.autoBidStepAmount);
    const minNext = Number.parseFloat(minNextMoney);

    const actor = { userId: input.placedByUserId, legalEntityId: input.buyerLegalEntityId };
    if (bidLeadership(bidParty(winning), actor) === "other_account") {
      return err(
        new BidError(LEADING_FOR_OTHER_ACCOUNT_MESSAGE, 400, LEADING_FOR_OTHER_ACCOUNT_CODE),
      );
    }
    if (isLeadingAs(bidParty(winning), actor)) {
      // A raised maximum that now reaches the reserve lifts the price to it. That is a price
      // change like any other, so it goes through the bid pipeline (events, anti-snipe, early
      // close, notifications and the broadcast); only a settings change stays out of it.
      const reservePrice = settleProxyPrice({
        winnerCeiling: maxStr,
        runnerUpCeiling: null,
        winnerStep: stepStr,
        reservePrice: lot.reservePrice,
      });
      let settingsOnly = true;
      if (reservePrice && moneyStringGtCurrent(reservePrice, lot.currentPrice)) {
        const lifted = await this.opts.bidPlacer.placeBid({
          placedByUserId: input.placedByUserId,
          buyerLegalEntityId: input.buyerLegalEntityId,
          lotId: input.lotId,
          amount: Number.parseFloat(reservePrice),
          maxAutoBidAmount: input.maxAutoBidAmount,
          autoBidStepAmount: input.autoBidStepAmount,
          placement: { placedVia: "web" },
          raiseOwnMaximum: true,
          ...guardFields,
        });
        if (lifted.isOk()) {
          return ok({ maxAutoBidAmount: maxStr, autoBidStepAmount: stepStr, isActive: true });
        }
        if (lifted.error.code === "leader_changed") {
          // The lead changed hands while we were deciding: fall through to a normal bid below.
          settingsOnly = false;
        } else if (lifted.error.code !== "lift_not_needed") {
          return err(lifted.error);
        }
        // "lift_not_needed": a concurrent or retried raise already lifted the price under the
        // lot lock, so only the settings are left to save.
      }
      if (settingsOnly) {
        let updated: AutoBidSettings | null;
        let assessed: Awaited<
          ReturnType<NonNullable<typeof this.opts.amountGuard>["assessInTransaction"]>
        > | null = null;
        try {
          updated = await this.opts.repos.runInTransaction(async ({ lot: lots, bid: bids }, tx) => {
            const lotRow = await lots.findByIdForUpdate(input.lotId);
            if (!lotRow || lotRow.status !== "active") {
              throw new BidError("Lot is not accepting bids", 400);
            }
            if (!isLeadingAs(bidParty(await bids.findWinningBid(input.lotId)), actor)) {
              return null;
            }
            // A higher maximum commits the organisation to more: the same locked checks a bid
            // runs, in the same order, taken after the lot lock like the bid transaction: the
            // ceiling, the organisation limits, then the large-bid confirmation.
            const raised = {
              placedByUserId: input.placedByUserId,
              buyerLegalEntityId: input.buyerLegalEntityId,
              lotId: input.lotId,
              amount: Number.parseFloat(lotRow.currentPrice),
              maxAutoBidAmount: input.maxAutoBidAmount,
              ...guardFields,
            };
            const assessment = await this.opts.amountGuard?.assessInTransaction(tx, raised, lotRow);
            assessed = assessment ?? null;
            await this.opts.limitGuard?.assertInTransaction(tx, {
              placedByUserId: input.placedByUserId,
              buyerLegalEntityId: input.buyerLegalEntityId,
              lotId: input.lotId,
              saleId: lotRow.saleId ?? null,
              amount: Number.parseFloat(lotRow.currentPrice),
              maxAutoBidAmount: input.maxAutoBidAmount,
            });
            if (assessment) await this.opts.amountGuard?.confirmInTransaction(tx, assessment);
            await bids.updateProxySettingsForBidderOnLot(input.lotId, input.placedByUserId, {
              maxAutoBidAmount: maxStr,
              autoBidStepAmount: stepStr,
            });
            return { maxAutoBidAmount: maxStr, autoBidStepAmount: stepStr, isActive: true };
          });
        } catch (e) {
          if (e instanceof BidError) return err(e);
          throw e;
        }
        // Committed: only now are `confirmed` and `capped_ceiling` counted.
        this.opts.amountGuard?.recordCommitted(assessed);
        if (updated) {
          this.opts.paddles?.ensure({
            userId: input.placedByUserId,
            buyerLegalEntityId: input.buyerLegalEntityId,
            lotId: input.lotId,
            saleId: lot.saleId ?? null,
          });
          return ok(updated);
        }
      }
    }

    const result = this.opts.bidPlacerWithIdempotency
      ? await this.opts.bidPlacerWithIdempotency.placeBidWithIdempotency({
          placedByUserId: input.placedByUserId,
          ...(input.buyerLegalEntityId ? { buyerLegalEntityId: input.buyerLegalEntityId } : {}),
          ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
          lotId: input.lotId,
          amount: minNext,
          maxAutoBidAmount: input.maxAutoBidAmount,
          autoBidStepAmount: input.autoBidStepAmount,
          placedVia: "web",
          ...guardFields,
        })
      : null;

    if (result) {
      if (result.type === "err") return err(result.error);
      return ok(result.body.data);
    }

    const legacy = await this.opts.bidPlacer.placeBid({
      placedByUserId: input.placedByUserId,
      buyerLegalEntityId: input.buyerLegalEntityId,
      lotId: input.lotId,
      amount: minNext,
      maxAutoBidAmount: input.maxAutoBidAmount,
      autoBidStepAmount: input.autoBidStepAmount,
      placement: { placedVia: "web" },
      ...guardFields,
    });
    if (legacy.isErr()) return err(legacy.error);
    return ok(legacy.value);
  }

  async clearAutoBid(input: {
    lotId: string;
    placedByUserId: string;
  }): Promise<Result<{ cleared: number }, BidError>> {
    const lot = await this.opts.repos.root.lot.findById(input.lotId);
    if (!lot) return err(new BidError("Lot not found", 404));
    // The lot lock orders this against an in-flight bid, which resolves proxies under the same lock.
    const cleared = await this.opts.repos.runInTransaction(async ({ lot: lots, bid: bids }) => {
      await lots.findByIdForUpdate(input.lotId);
      return bids.clearProxyAutoBidForBidderOnLot(input.lotId, input.placedByUserId);
    });
    if (cleared > 0 && this.opts.notifications) {
      void this.opts.notifications.notifyProxyCancelled(
        input.lotId,
        input.placedByUserId,
        "user_cleared",
      );
    }
    return ok({ cleared });
  }

  /** Allowed step options for buyer UI. */
  listAllowedSteps(lot: Lot): number[] {
    return listAllowedAutoBidSteps({
      autoBidEnabled: lot.autoBidEnabled ?? true,
      minBidIncrement: lot.minBidIncrement,
      autoBidStepMin: lot.autoBidStepMin ?? null,
      autoBidStepMax: lot.autoBidStepMax ?? null,
      autoBidStepPresets: lot.autoBidStepPresets ?? null,
    });
  }
}
