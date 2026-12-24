import type { Database } from "@auction/db";
import { bidParty, isBiddingClosedStatus, isLeadingAs, nextBidAmount } from "@auction/domain";
import { formatMoneyMajor } from "@auction/email";
import type {
  IAntiShillingGuard,
  IBidRepository,
  ILotRepository,
  IRepositoryFactory,
  ISaleroomSessionLookup,
} from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import { numberToMinorUnits, parseMoneyToMinorUnits } from "@auction/validators";
import { BidError } from "../bid-error.js";
import {
  moneyLt,
  moneyStringGtCurrent,
  numberToMoneyString,
  settleProxyPrice,
} from "../bid-money.js";
import type { BidPolicyConfig } from "../bid-policy.js";
import type { IDomainEventSink, ILotStrategyFactory, PlaceBidInput } from "../ports.js";
import type { BidAmountAssessment, IBidAmountGuard } from "./bid-amount-guard.js";
import type { BidCriticalNotificationStager } from "./bid-critical-notification.stager.js";
import { publishBidMilestoneDomainEvents } from "./bid-milestone-domain-events.js";
import type { BidNotificationCoordinator } from "./bid-notification.coordinator.js";
import type { IBidPlacementLimitGuard } from "./bid-placement-limit.guard.js";
import type { EarlyCloseHandler } from "./early-close.handler.js";
import type { ProxyAutoBidResolver, ProxyCancelNotification } from "./proxy-auto-bid.resolver.js";
import type { SaleroomBidGate } from "./saleroom-bid.gate.js";

export type PlaceBidPipelineDeps = {
  strategyFactory: ILotStrategyFactory;
  saleroomBidGate: SaleroomBidGate;
  saleroomSessionLookup: ISaleroomSessionLookup | null;
  antiShillingGuard: IAntiShillingGuard | null;
  proxyResolver: ProxyAutoBidResolver;
  earlyCloseHandler: EarlyCloseHandler;
  criticalNotificationStager: BidCriticalNotificationStager;
  notificationCoordinator: BidNotificationCoordinator;
  repos: IRepositoryFactory;
  englishOnlyAuctions: boolean;
  bidPolicy: BidPolicyConfig;
  domainEventSink?: IDomainEventSink | null;
  /** Organisation bidding limits, checked again under a lock once the lot is locked. */
  limitGuard?: IBidPlacementLimitGuard | null;
  /** The bid ceiling and the large-bid confirmation, checked once the lot is locked. */
  amountGuard?: IBidAmountGuard | null;
};

export type PlaceBidTxOutcome = {
  created: Bid;
  lot: Lot;
  nextEnd: Date;
  endedEarly: boolean;
  /** What the amount guard held back to count once this transaction commits. */
  amountAssessment?: BidAmountAssessment | undefined;
};

export type PlaceBidInTransactionInput = PlaceBidInput & {
  pendingProxyCancels: ProxyCancelNotification[];
};

export async function validateLotForBid(
  deps: PlaceBidPipelineDeps,
  input: PlaceBidInTransactionInput,
  lots: ILotRepository,
  bids: IBidRepository,
  tx: Database,
): Promise<{ lotRow: Lot; prevWinnerId: string | null; prevWinningBid: Bid | null }> {
  const { placedByUserId, buyerLegalEntityId, lotId } = input;

  const lotRow = await lots.findByIdForUpdate(lotId);
  if (!lotRow) {
    throw new BidError("Lot not found", 404);
  }
  if (lotRow.status !== "active") {
    throw new BidError(
      "Lot is not accepting bids",
      400,
      isBiddingClosedStatus(lotRow.status) ? "lot_closed" : undefined,
    );
  }

  const skipCatalogEndTime =
    deps.saleroomSessionLookup != null &&
    (await deps.saleroomSessionLookup.shouldSkipAntiSnipeForLot(lotId));
  if (!skipCatalogEndTime && Date.now() > lotRow.endTime.getTime()) {
    throw new BidError("Lot has ended", 400, "lot_closed");
  }

  const onBlock = await deps.saleroomBidGate.assertCanBidOnLot({
    lotId,
    saleId: lotRow.saleId,
    tx,
  });
  if (onBlock.isErr()) {
    throw onBlock.error;
  }

  const strategy = deps.strategyFactory.create(lotRow.auctionType);
  const selfService = strategy.validateSelfServiceAllowed?.(lotRow, deps.englishOnlyAuctions);
  if (selfService?.isErr()) {
    throw selfService.error;
  }

  if (
    deps.antiShillingGuard &&
    (await deps.antiShillingGuard.violatesAntiShilling({
      bidderUserId: placedByUserId,
      buyerLegalEntityId,
      lot: lotRow,
    }))
  ) {
    throw new BidError("Seller cannot bid on own lot", 400, "seller_cannot_bid");
  }

  const prevWinning = await bids.findWinningBid(lotId);
  const prevWinnerId = prevWinning?.placedByUserId ?? prevWinning?.bidderId ?? null;

  return { lotRow, prevWinnerId, prevWinningBid: prevWinning };
}

/** The standing maximum and step a bid carries, as money; none unless the maximum reaches the bid. */
export function deriveProxyTerms(input: {
  amount: number;
  maxAutoBidAmount?: number | undefined;
  autoBidStepAmount?: number | undefined;
}): { maxStr: string | null; stepStr: string | null; hasMax: boolean } {
  const { amount, maxAutoBidAmount, autoBidStepAmount } = input;
  const hasMax =
    maxAutoBidAmount !== undefined &&
    Number.isFinite(maxAutoBidAmount) &&
    maxAutoBidAmount >= amount;
  const maxStr = hasMax ? numberToMoneyString(maxAutoBidAmount) : null;
  const hasStep =
    hasMax &&
    autoBidStepAmount !== undefined &&
    Number.isFinite(autoBidStepAmount) &&
    autoBidStepAmount > 0;
  const stepStr = hasStep ? numberToMoneyString(autoBidStepAmount) : null;
  return { maxStr, stepStr, hasMax };
}

export function applyStrategyBidValidation(
  deps: PlaceBidPipelineDeps,
  input: PlaceBidInTransactionInput,
  lotRow: Lot,
  prevWinningBid: Bid | null,
): {
  strategy: ReturnType<ILotStrategyFactory["create"]>;
  nextPrice: number;
  amountStr: string;
  maxStr: string | null;
  stepStr: string | null;
  hasMax: boolean;
} {
  const {
    placedByUserId,
    buyerLegalEntityId,
    amount,
    maxAutoBidAmount,
    autoBidStepAmount,
    placement: bidPlacement,
  } = input;

  const strategy = deps.strategyFactory.create(lotRow.auctionType);
  // A leader raising their own maximum places no new bid of their own, so the increment and
  // "already leading" rules do not apply; the lot lock, status and seller checks already ran.
  if (!input.raiseOwnMaximum) {
    const validation = strategy.validateBid(
      lotRow,
      {
        placedByUserId,
        buyerLegalEntityId,
        amount,
        bidderId: placedByUserId,
      },
      {
        currentWinnerId: prevWinningBid?.placedByUserId ?? prevWinningBid?.bidderId ?? null,
        currentWinnerLegalEntityId: prevWinningBid?.buyerLegalEntityId ?? null,
        placedVia: bidPlacement?.placedVia ?? null,
        seenNextBid: input.seenNextBid ?? null,
      },
    );
    if (validation.isErr()) {
      throw validation.error;
    }
  }

  const nextPrice = strategy.getNextPrice(lotRow, amount);
  const amountStr = numberToMoneyString(nextPrice);
  const { maxStr, stepStr, hasMax } = deriveProxyTerms({
    amount,
    maxAutoBidAmount,
    autoBidStepAmount,
  });

  return { strategy, nextPrice, amountStr, maxStr, stepStr, hasMax };
}

export async function createInitialBid(
  bids: IBidRepository,
  input: PlaceBidInTransactionInput,
  amountStr: string,
  maxStr: string | null,
  stepStr: string | null,
  hasMax: boolean,
): Promise<Bid> {
  const { placedByUserId, buyerLegalEntityId, lotId, placement: bidPlacement } = input;

  return bids.create({
    lotId,
    placedByUserId,
    buyerLegalEntityId,
    amount: amountStr,
    isWinning: false,
    isAutoBid: hasMax,
    maxAutoBidAmount: maxStr,
    autoBidStepAmount: stepStr,
    ...(bidPlacement?.placedVia != null ? { placedVia: bidPlacement.placedVia } : {}),
    ...(bidPlacement?.telephoneBookingId != null
      ? { telephoneBookingId: bidPlacement.telephoneBookingId }
      : {}),
    ...(bidPlacement?.clerkUserId != null ? { clerkUserId: bidPlacement.clerkUserId } : {}),
    ...(input.internalPlacementKey != null
      ? { internalPlacementKey: input.internalPlacementKey }
      : {}),
    ...(hasMax && input.maxAutoBidSetAt != null ? { maxAutoBidSetAt: input.maxAutoBidSetAt } : {}),
  });
}

/**
 * Leader raising their own maximum: the bidder must still hold the lead under the lot lock, and
 * an unchanged maximum keeps the time it was first set, so the earlier-maximum tie-break holds.
 */
async function prepareOwnMaximumRaise(
  rawInput: PlaceBidInTransactionInput,
  lotRow: Lot,
  bids: IBidRepository,
  prevWinningBid: Bid | null,
): Promise<PlaceBidInTransactionInput> {
  if (
    !isLeadingAs(bidParty(prevWinningBid), {
      userId: rawInput.placedByUserId,
      legalEntityId: rawInput.buyerLegalEntityId,
    })
  ) {
    throw new BidError("Another bid was placed; please retry", 409, "leader_changed");
  }
  // The caller decided to lift from a lot read outside the lock. Recompute the lift from the
  // locked row: a concurrent or retried raise may already have lifted the price, and then there
  // is nothing left to place (the caller falls back to a settings-only update).
  if (rawInput.maxAutoBidAmount === undefined || rawInput.autoBidStepAmount === undefined) {
    throw new BidError("No reserve lift is needed", 409, "lift_not_needed");
  }
  const lift = settleProxyPrice({
    winnerCeiling: numberToMoneyString(rawInput.maxAutoBidAmount),
    runnerUpCeiling: null,
    winnerStep: numberToMoneyString(rawInput.autoBidStepAmount),
    reservePrice: lotRow.reservePrice,
  });
  if (!lift || !moneyStringGtCurrent(lift, lotRow.currentPrice)) {
    throw new BidError("No reserve lift is needed", 409, "lift_not_needed");
  }
  const input = { ...rawInput, amount: Number.parseFloat(lift) };
  if (input.maxAutoBidAmount === undefined) return input;
  const states = await bids.listBidderCeilingStates(input.lotId);
  const own = states.find((s) => s.bidderId === input.placedByUserId);
  const sameMax =
    own != null &&
    own.ceilingSetAt != null &&
    parseMoneyToMinorUnits(own.ceiling) === numberToMinorUnits(input.maxAutoBidAmount);
  if (sameMax && own?.ceilingSetAt) return { ...input, maxAutoBidSetAt: own.ceilingSetAt };
  // A different maximum replaces the old one on every row of this bidder, so a higher maximum
  // they have since lowered cannot keep bidding for them from an earlier row.
  if (input.autoBidStepAmount !== undefined) {
    await bids.updateProxySettingsForBidderOnLot(input.lotId, input.placedByUserId, {
      maxAutoBidAmount: numberToMoneyString(input.maxAutoBidAmount),
      autoBidStepAmount: numberToMoneyString(input.autoBidStepAmount),
    });
  }
  return input;
}

export async function applyProxyResolution(
  deps: PlaceBidPipelineDeps,
  input: PlaceBidInTransactionInput,
  lotRow: Lot,
  bids: IBidRepository,
  tx: Database,
  lastBid: Bid,
  /** The lot's effective ceiling: a proxy answer never goes above it. */
  ceiling: string | null = null,
): Promise<Bid> {
  const { lotId } = input;

  if (deps.antiShillingGuard) {
    await deps.proxyResolver.cancelViolatingProxyBids(
      lotId,
      lotRow,
      bids,
      tx,
      input.pendingProxyCancels,
    );
  }

  if (lotRow.auctionType === "english" || lotRow.auctionType === "buy_it_now") {
    return deps.proxyResolver.resolve(
      bids,
      lotId,
      lotRow,
      lastBid,
      tx,
      input.pendingProxyCancels,
      ceiling,
    );
  }

  return lastBid;
}

export async function applyAntiSnipeExtension(
  deps: PlaceBidPipelineDeps,
  input: PlaceBidInTransactionInput,
  lotRow: Lot,
  lots: ILotRepository,
  strategy: ReturnType<ILotStrategyFactory["create"]>,
  nextPrice: number,
): Promise<Date> {
  const { placedByUserId, buyerLegalEntityId, lotId } = input;

  let nextEnd = lotRow.endTime;
  const skipAntiSnipe =
    deps.saleroomSessionLookup != null &&
    (await deps.saleroomSessionLookup.shouldSkipAntiSnipeForLot(lotId));
  if (
    !skipAntiSnipe &&
    strategy.shouldExtendTime(
      lotRow,
      {
        placedByUserId,
        buyerLegalEntityId,
        amount: nextPrice,
        bidderId: placedByUserId,
      },
      deps.bidPolicy,
    )
  ) {
    nextEnd = new Date(lotRow.endTime.getTime() + deps.bidPolicy.antiSnipingExtensionMs);
    await lots.extendEndTime(lotId, nextEnd);
  }

  return nextEnd;
}

export async function persistBidOutcome(
  deps: PlaceBidPipelineDeps,
  input: PlaceBidInTransactionInput,
  lotRow: Lot,
  lots: ILotRepository,
  bids: IBidRepository,
  tx: Database,
  lastBid: Bid,
  prevWinnerId: string | null,
  prevWinningBid: Bid | null,
  isFirstBidForUserOnLot: boolean,
  strategy: ReturnType<ILotStrategyFactory["create"]>,
  nextEnd: Date,
): Promise<PlaceBidTxOutcome> {
  const { placedByUserId, buyerLegalEntityId, lotId } = input;

  await publishBidMilestoneDomainEvents(deps.domainEventSink, tx, {
    lotId,
    winningBid: lastBid,
    prevWinnerId,
    prevWinningBid,
    isFirstBidForUserOnLot,
  });

  await bids.markWinningBid(lotId, lastBid.id);
  if (lotRow.auctionType === "sealed") {
    await lots.updateCurrentPrice(lotId, lotRow.startingPrice);
  } else {
    await lots.updateCurrentPrice(lotId, lastBid.amount);
  }

  const earlyClose = await deps.earlyCloseHandler.tryEarlyClose({
    strategy,
    lots,
    lotRow,
    lastBid,
    buyerLegalEntityId,
    placedByUserId,
    tx,
  });
  const endedEarly = earlyClose != null;

  await deps.criticalNotificationStager.stageInTransaction({
    lotId,
    lotRow,
    created: lastBid,
    prevWinnerId,
    prevWinnerLegalEntityId: prevWinningBid?.buyerLegalEntityId ?? null,
    endedEarly,
    bids,
    tx,
  });

  return { created: lastBid, lot: lotRow, nextEnd, endedEarly };
}

/**
 * The lowest leading bid for a first maximum, from the lot as locked: English and buy-it-now lots
 * only, and only when the maximum reaches it. Sealed and Dutch lots take no standing maximum.
 */
function withOpeningBid(
  input: PlaceBidInTransactionInput,
  lotRow: Lot,
): PlaceBidInTransactionInput {
  if (lotRow.auctionType !== "english" && lotRow.auctionType !== "buy_it_now") {
    throw new BidError(
      "A maximum cannot be left on this kind of lot",
      400,
      "maximum_not_available",
    );
  }
  const next = nextBidAmount(lotRow);
  const max = input.maxAutoBidAmount ?? input.amount;
  if (moneyLt(numberToMoneyString(max), next)) {
    throw new BidError(
      `This lot is open. Your maximum must be at least the next bid, ${formatMoneyMajor(next) ?? next}.`,
      400,
      "maximum_below_next_bid",
      { nextBidAmount: next, nearestValidAmount: next },
    );
  }
  return { ...input, amount: Number.parseFloat(next) };
}

export async function runPlaceBidInTransaction(
  deps: PlaceBidPipelineDeps,
  rawInput: PlaceBidInTransactionInput,
  lots: ILotRepository,
  bids: IBidRepository,
  tx: Database,
): Promise<PlaceBidTxOutcome & { prevWinnerId: string | null }> {
  const validated = await validateLotForBid(deps, rawInput, lots, bids, tx);
  const { lotRow, prevWinnerId, prevWinningBid } = validated;
  const openingInput = rawInput.openingMaximum ? withOpeningBid(rawInput, lotRow) : rawInput;
  const openedInput = openingInput.raiseOwnMaximum
    ? await prepareOwnMaximumRaise(openingInput, lotRow, bids, prevWinningBid)
    : openingInput;
  // R4: strategy rules, then the ceiling, then the organisation limits, then the large-bid
  // confirmation. The confirmation comes last so nobody is asked to confirm a bid a limit refuses.
  const strategyChecked = applyStrategyBidValidation(deps, openedInput, lotRow, prevWinningBid);
  const assessment = await deps.amountGuard?.assessInTransaction(tx, openedInput, lotRow);
  // An absentee maximum above the ceiling is bid at the ceiling.
  const input =
    assessment?.cappedMaximum !== undefined
      ? { ...openedInput, maxAutoBidAmount: assessment.cappedMaximum }
      : openedInput;
  await deps.limitGuard?.assertInTransaction(tx, {
    placedByUserId: input.placedByUserId,
    buyerLegalEntityId: input.buyerLegalEntityId,
    lotId: input.lotId,
    saleId: lotRow.saleId ?? null,
    amount: input.amount,
    maxAutoBidAmount: input.maxAutoBidAmount,
  });
  if (assessment) await deps.amountGuard?.confirmInTransaction(tx, assessment);
  const existingBidders = await bids.listDistinctBidderIds(input.lotId);
  const isFirstBidForUserOnLot = !existingBidders.includes(input.placedByUserId);
  const { strategy, nextPrice, amountStr } = strategyChecked;
  const { maxStr, stepStr, hasMax } = deriveProxyTerms(input);

  let lastBid = await createInitialBid(bids, input, amountStr, maxStr, stepStr, hasMax);
  lastBid = await applyProxyResolution(
    deps,
    input,
    lotRow,
    bids,
    tx,
    lastBid,
    assessment?.ceiling ?? null,
  );
  const nextEnd = await applyAntiSnipeExtension(deps, input, lotRow, lots, strategy, nextPrice);
  const outcome = await persistBidOutcome(
    deps,
    input,
    lotRow,
    lots,
    bids,
    tx,
    lastBid,
    prevWinnerId,
    prevWinningBid,
    isFirstBidForUserOnLot,
    strategy,
    nextEnd,
  );

  return { ...outcome, prevWinnerId, amountAssessment: assessment };
}

export async function notifyAfterBidCommitted(
  deps: PlaceBidPipelineDeps,
  input: PlaceBidInput,
  txOutcome: PlaceBidTxOutcome & { prevWinnerId: string | null },
  pendingProxyCancels: ProxyCancelNotification[],
): Promise<void> {
  const { lotId } = input;
  const { created, lot, nextEnd, endedEarly, prevWinnerId } = txOutcome;

  const displayPrice =
    lot.auctionType === "sealed" && !endedEarly ? lot.startingPrice : created.amount;
  const createdUserId = created.placedByUserId ?? created.bidderId ?? null;

  const updatedLot: Lot = endedEarly
    ? {
        ...lot,
        endTime: nextEnd,
        currentPrice: created.amount,
        status: "ended",
        winnerId: createdUserId,
        ...(created.buyerLegalEntityId ? { buyerLegalEntityId: created.buyerLegalEntityId } : {}),
      }
    : nextEnd.getTime() !== lot.endTime.getTime()
      ? { ...lot, endTime: nextEnd, currentPrice: displayPrice }
      : { ...lot, currentPrice: displayPrice };

  await deps.proxyResolver.flushPendingProxyCancels(pendingProxyCancels);

  await deps.notificationCoordinator.afterBidCommitted({
    lotId,
    displayPrice,
    updatedLot,
    created,
    prevWinnerId,
    nextEnd,
    lotEndBefore: lot.endTime,
    endedEarly,
    bidCount: await deps.repos.root.bid.countForLot(lotId),
  });
}
