import type { Lot } from "@auction/types";
import {
  addMoneyStrings,
  minMoneyStrings,
  moneyGte,
  moneyLt,
  numberToMinorUnits,
  numberToMoneyString,
  parseMoneyToMinorUnits,
} from "./money-compare.js";

export function lotMinIncrementMoney(lot: Lot): string {
  const n = Number.parseFloat(lot.minBidIncrement);
  if (Number.isFinite(n) && n > 0) return numberToMoneyString(n);
  return "0.01";
}

export function lotDefaultAutoBidStepMin(lot: Lot): string {
  const stepMin = lot.autoBidStepMin ? Number.parseFloat(lot.autoBidStepMin) : Number.NaN;
  const lotMin = lotMinIncrementMoney(lot);
  if (Number.isFinite(stepMin) && stepMin > 0) {
    const stepStr = numberToMoneyString(stepMin);
    return moneyGte(stepStr, lotMin) ? stepStr : lotMin;
  }
  return lotMin;
}

export function effectiveBidderStepMoney(
  lot: Lot,
  autoBidStepAmount: string | null | undefined,
): string {
  const lotMin = lotMinIncrementMoney(lot);
  if (autoBidStepAmount != null && autoBidStepAmount.trim() !== "") {
    return moneyGte(autoBidStepAmount, lotMin) ? autoBidStepAmount : lotMin;
  }
  return lotDefaultAutoBidStepMin(lot);
}

export function minBidAmountMoney(currentPrice: string, increment: string): string {
  return addMoneyStrings(currentPrice, increment);
}

export function bidAmountBelowMinimum(
  bidAmount: number,
  currentPrice: string,
  increment: string,
): boolean {
  const minMinor = parseMoneyToMinorUnits(minBidAmountMoney(currentPrice, increment));
  return numberToMinorUnits(bidAmount) < minMinor;
}

/**
 * The price the leading maximum should stand at, by the usual proxy-bidding rules:
 * - against a rival maximum, one of the leader's own steps above it, never above the leader's
 *   maximum; an equal maximum is settled at that maximum (the earlier one leads);
 * - a maximum at or above the reserve lifts the price to the reserve, so a lot is not left below
 *   a reserve its leading bidder has already authorised;
 * - with no rival and no reserve to reach there is nothing to settle (`null`).
 * The caller decides whether the result differs from the price already standing.
 */
export function settleProxyPrice(params: {
  winnerCeiling: string;
  runnerUpCeiling: string | null;
  winnerStep: string;
  reservePrice?: string | null;
}): string | null {
  const { winnerCeiling, runnerUpCeiling, winnerStep } = params;
  const contested = contestedProxyPrice(winnerCeiling, runnerUpCeiling, winnerStep);
  const reserve = params.reservePrice?.trim() ? params.reservePrice.trim() : null;
  if (reserve == null || !moneyGte(winnerCeiling, reserve)) return contested;
  return contested != null && moneyGte(contested, reserve) ? contested : reserve;
}

function contestedProxyPrice(
  winnerCeiling: string,
  runnerUpCeiling: string | null,
  winnerStep: string,
): string | null {
  if (runnerUpCeiling == null) return null;
  const winnerMinor = parseMoneyToMinorUnits(winnerCeiling);
  const runnerUpMinor = parseMoneyToMinorUnits(runnerUpCeiling);
  if (winnerMinor > runnerUpMinor) {
    return minMoneyStrings(winnerCeiling, addMoneyStrings(runnerUpCeiling, winnerStep));
  }
  return winnerMinor === runnerUpMinor ? winnerCeiling : null;
}

export function moneyStringGtCurrent(money: string, currentPrice: string): boolean {
  return moneyLt(currentPrice, money);
}
