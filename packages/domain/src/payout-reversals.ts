/**
 * Partial reversals of a seller's Stripe transfers, and recovery of money a seller owes back.
 *
 * Public API:
 * - `planReversals(facts)`: which of the reversals Stripe lists for a transfer are new, and what
 *   the transfer's reversed total becomes. A reversal is known by its Stripe ID, so a repeated
 *   event, a late event and a second reversal all add up correctly.
 * - `payoutReversalState(transfers)`: whether a payout's transfers are untouched, partly reversed
 *   or all reversed in full. Only the last makes the payout `reversed`.
 * - `splitRecovery(recovered, owed)` and `recoveryBeyondDebt(recovered, debt)`: what part of
 *   recovered money clears a debt, and what part has none to clear.
 * - `recoveryRefusal(facts)`: whether staff may recover an amount from a seller (by reversing part
 *   of a transfer, or by recording money received).
 * - `moneyReceivedRefusal(facts)`: whether the details staff enter for money received are usable.
 *
 * All amounts are whole pence.
 */
import { poundsLabel } from "./payout-amounts.js";

/** A reversal as Stripe lists it on a transfer. */
export type ListedReversal = {
  id: string;
  amountMinor: number;
  /** When Stripe made it, in seconds; needed only to tell which reversals were counted before. */
  created?: number | undefined;
  /** The request staff made for it, when staff asked Stripe for it. */
  requestId?: string | null | undefined;
};

export type ReversalPlanFacts = {
  /** The transfer's amount. */
  transferMinor: number;
  /** How much of it is already recorded as reversed. */
  reversedMinor: number;
  /**
   * How much of `reversedMinor` no reversal record accounts for: a transfer backfilled from a
   * payout that was reversed before reversals were recorded one by one. The oldest reversals that
   * make up that amount are already counted.
   */
  unrecordedMinor?: number;
  /** Every reversal Stripe lists for the transfer. */
  listed: ReadonlyArray<ListedReversal>;
  /** The reversal IDs already recorded, on this transfer or any other. */
  recordedIds: ReadonlySet<string>;
};

export type ReversalPlan =
  | {
      ok: true;
      /** Listed reversals already counted in the transfer's reversed total: recorded, not credited. */
      alreadyCounted: ListedReversal[];
      /** Listed reversals not recorded yet, each once, in the order listed. */
      fresh: ListedReversal[];
      /** What the transfer's reversed total is once `fresh` is recorded. */
      reversedMinor: number;
    }
  | {
      ok: false;
      code: "invalid_amount" | "over_reversed" | "unaccounted_reversal";
      reversalId?: string;
    };

const isPositivePence = (value: number) => Number.isSafeInteger(value) && value > 0;

/**
 * Splits the reversals Stripe lists for a transfer into those recorded, those already counted in
 * the transfer's total before they were recorded, and new ones. The oldest listed reversals that
 * add up to the unrecorded part of the total are the counted ones; if they do not add up exactly,
 * the history cannot be told apart and nothing is recorded.
 */
export function planReversals(facts: ReversalPlanFacts): ReversalPlan {
  if (!Number.isSafeInteger(facts.transferMinor) || facts.transferMinor < 0) {
    return { ok: false, code: "invalid_amount" };
  }
  if (
    !Number.isSafeInteger(facts.reversedMinor) ||
    facts.reversedMinor < 0 ||
    facts.reversedMinor > facts.transferMinor
  ) {
    return { ok: false, code: "invalid_amount" };
  }
  const unrecorded = facts.unrecordedMinor ?? 0;
  if (!Number.isSafeInteger(unrecorded) || unrecorded < 0 || unrecorded > facts.reversedMinor) {
    return { ok: false, code: "invalid_amount" };
  }
  const seen = new Set<string>();
  const unknown: ListedReversal[] = [];
  for (const reversal of facts.listed) {
    if (!isPositivePence(reversal.amountMinor)) {
      return { ok: false, code: "invalid_amount", reversalId: reversal.id };
    }
    if (facts.recordedIds.has(reversal.id) || seen.has(reversal.id)) continue;
    seen.add(reversal.id);
    unknown.push(reversal);
  }
  const alreadyCounted: ListedReversal[] = [];
  let toAccountFor = unrecorded;
  if (toAccountFor > 0) {
    // A reversal staff asked for is never one that was counted before: it was made after.
    const oldestFirst = unknown
      .filter((reversal) => !reversal.requestId)
      .sort(
        (a, b) => (a.created ?? Number.POSITIVE_INFINITY) - (b.created ?? Number.POSITIVE_INFINITY),
      );
    for (const reversal of oldestFirst) {
      if (toAccountFor === 0) break;
      if (reversal.created === undefined || reversal.amountMinor > toAccountFor) {
        return { ok: false, code: "unaccounted_reversal", reversalId: reversal.id };
      }
      alreadyCounted.push(reversal);
      toAccountFor -= reversal.amountMinor;
    }
    if (toAccountFor > 0) return { ok: false, code: "unaccounted_reversal" };
  }
  const counted = new Set(alreadyCounted.map((reversal) => reversal.id));
  const fresh: ListedReversal[] = [];
  let reversedMinor = facts.reversedMinor;
  for (const reversal of unknown) {
    if (counted.has(reversal.id)) continue;
    reversedMinor += reversal.amountMinor;
    if (reversedMinor > facts.transferMinor) {
      return { ok: false, code: "over_reversed", reversalId: reversal.id };
    }
    fresh.push(reversal);
  }
  return { ok: true, alreadyCounted, fresh, reversedMinor };
}

/**
 * How much of a recovery clears what the seller owes, and how much has nothing to clear. Money
 * Stripe took back that the seller does not owe is never netted automatically: it waits for a
 * finance decision.
 */
export function splitRecovery(
  recoveredMinor: number,
  owedMinor: number,
): { matchedMinor: number; unmatchedMinor: number } {
  const owed = Math.max(0, owedMinor);
  const matchedMinor = Math.min(recoveredMinor, owed);
  return { matchedMinor, unmatchedMinor: recoveredMinor - matchedMinor };
}

/**
 * Recovered money beyond the debt it was meant to clear: a credit that would be paid to the seller
 * if it were treated as part of their balance. One rule for every place that asks.
 */
export function recoveryBeyondDebt(recoveredMinor: number, debtMinor: number): number {
  return Math.max(0, recoveredMinor - Math.max(0, debtMinor));
}

/** One of a payout's transfers, as far as reversals go. */
export type ReversibleTransfer = { amountMinor: number; reversedMinor: number };

export type PayoutReversalState = {
  state: "none" | "partial" | "full";
  /** Pence reversed across the payout's transfers. */
  reversedMinor: number;
  /** Pence of those transfers not yet reversed. */
  remainingMinor: number;
};

/**
 * A payout is `reversed` only when every transfer is reversed in full. Transfers of zero are not
 * transfers (nothing was sent), and a payout with none is never reversed.
 */
export function payoutReversalState(
  transfers: ReadonlyArray<ReversibleTransfer>,
): PayoutReversalState {
  const sent = transfers.filter((transfer) => transfer.amountMinor > 0);
  const total = sent.reduce((sum, transfer) => sum + transfer.amountMinor, 0);
  const reversedMinor = sent.reduce((sum, transfer) => sum + transfer.reversedMinor, 0);
  const remainingMinor = total - reversedMinor;
  if (sent.length === 0 || reversedMinor === 0) {
    return { state: "none", reversedMinor, remainingMinor };
  }
  return { state: remainingMinor === 0 ? "full" : "partial", reversedMinor, remainingMinor };
}

export type RecoveryRefusalCode =
  | "nothing_owed"
  | "invalid_amount"
  | "more_than_owed"
  | "more_than_transfer_left";

export type RecoveryRefusal = { code: RecoveryRefusalCode; message: string };

export type RecoveryFacts = {
  /** What the seller owes on their open payout, in pence; zero or less when they owe nothing. */
  owedMinor: number;
  /** The amount staff want to recover. */
  amountMinor: number;
  /** For a reversal: what is left of the transfer to reverse. Absent for money received. */
  transferLeftMinor?: number;
};

/** Staff may recover only what the seller owes, and from a transfer only what it still holds. */
export function recoveryRefusal(facts: RecoveryFacts): RecoveryRefusal | null {
  if (!isPositivePence(facts.amountMinor)) {
    return { code: "invalid_amount", message: "Enter an amount greater than £0.00." };
  }
  if (!Number.isSafeInteger(facts.owedMinor) || facts.owedMinor <= 0) {
    return { code: "nothing_owed", message: "This seller does not owe any money." };
  }
  if (facts.amountMinor > facts.owedMinor) {
    return {
      code: "more_than_owed",
      message: `The seller owes ${poundsLabel(facts.owedMinor)}. Enter that or less.`,
    };
  }
  if (facts.transferLeftMinor !== undefined && facts.amountMinor > facts.transferLeftMinor) {
    return {
      code: "more_than_transfer_left",
      message: `Only ${poundsLabel(facts.transferLeftMinor)} of this transfer is left to reverse.`,
    };
  }
  return null;
}

export type MoneyReceivedFacts = {
  method: "bank_transfer" | "cheque" | "other";
  /** What "other" means; required for it, and only for it. */
  methodOther: string | null;
  reference: string;
  /** The London day the money arrived, as YYYY-MM-DD. */
  receivedOn: string;
  /** The London day it is today, as YYYY-MM-DD. */
  today: string;
  note: string | null;
};

export type MoneyReceivedRefusalCode =
  | "reference_invalid"
  | "date_invalid"
  | "date_in_future"
  | "method_other_required"
  | "method_other_unexpected"
  | "note_too_long";

export type MoneyReceivedRefusal = { code: MoneyReceivedRefusalCode; message: string };

const refuseDetail = (code: MoneyReceivedRefusalCode, message: string): MoneyReceivedRefusal => ({
  code,
  message,
});

function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** The details of money received must say when, how and under what reference it arrived. */
export function moneyReceivedRefusal(facts: MoneyReceivedFacts): MoneyReceivedRefusal | null {
  const reference = facts.reference.trim();
  if (reference.length < 3 || reference.length > 100) {
    return refuseDetail("reference_invalid", "Enter the reference, between 3 and 100 characters.");
  }
  if (!isCalendarDay(facts.receivedOn)) {
    return refuseDetail("date_invalid", "Enter the date the money arrived.");
  }
  if (facts.receivedOn > facts.today) {
    return refuseDetail("date_in_future", "The date the money arrived cannot be in the future.");
  }
  const other = facts.methodOther?.trim() ?? "";
  if (facts.method === "other" && (other.length < 1 || other.length > 60)) {
    return refuseDetail(
      "method_other_required",
      "Say how the money arrived, in 60 characters or fewer.",
    );
  }
  if (facts.method !== "other" && other.length > 0) {
    return refuseDetail(
      "method_other_unexpected",
      "Only add a description when the method is Other.",
    );
  }
  if (facts.note !== null && facts.note.length > 500) {
    return refuseDetail("note_too_long", "Keep the note to 500 characters or fewer.");
  }
  return null;
}
