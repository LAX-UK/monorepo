import {
  type Clearing,
  type JoinBlocker,
  type PayoutClearingSettings,
  type PayoutPaymentMethod,
  type PreparationBlocker,
  clearingFor,
  evaluateJoin,
  londonDateOfInstant,
  payoutPreparationBlockers,
} from "./payout-clearing.js";
import { type FreezeFacts, isFrozen } from "./payout-state-machine.js";

/**
 * Preparing a seller's open payout: which sales are added to it today, and what state the
 * seller's payouts are in before anything is added. Pure; the caller reads the facts.
 *
 * Public API:
 * - `preparationReadiness(settings)`: `not_preparable` with what is unset, or `preparable`. While
 *   any clearing setting is unset nothing is prepared, on any path.
 * - `pendingSaleClearing(sale, settings)`: the day a waiting sale is dated from and its cleared and
 *   pay-by dates (a recorded transfer from the day it was received, a card payment from its
 *   captured day in London).
 * - `evaluatePendingSale(sale, settings, today)`: whether the sale joins the open payout today.
 * - `openPayoutPosition(scheduled)`: whether the seller has no open payout, one that takes lines,
 *   one that is frozen (so nothing is added to it), or several that must be combined first.
 */
export type PreparationReadiness =
  | { preparable: true }
  | { preparable: false; blockers: PreparationBlocker[] };

export function preparationReadiness(settings: PayoutClearingSettings): PreparationReadiness {
  const blockers = payoutPreparationBlockers(settings);
  return blockers.length === 0 ? { preparable: true } : { preparable: false, blockers };
}

/** A sale waiting to join a payout. */
export type PendingSale = {
  method: PayoutPaymentMethod;
  /**
   * The instant a card payment was captured. Left out for a payment staff recorded as received or a
   * private sale paid by a bank reference, which count from `receivedOn`.
   */
  capturedAt?: Date | null;
  /** The London day a recorded transfer arrived, or a bank reference was recorded. */
  receivedOn?: string | null;
};

/** The London day the sale's payment is dated, or `null` when the facts do not say. */
export function paymentDay(sale: PendingSale): string | null {
  if (sale.method === "stripe") {
    return sale.capturedAt ? londonDateOfInstant(sale.capturedAt) : null;
  }
  return sale.receivedOn ?? (sale.capturedAt ? londonDateOfInstant(sale.capturedAt) : null);
}

export function pendingSaleClearing(
  sale: PendingSale,
  settings: PayoutClearingSettings,
): Clearing | null {
  const paidOn = paymentDay(sale);
  return paidOn === null ? null : clearingFor({ method: sale.method, paidOn }, settings);
}

export type PendingSaleFacts = PendingSale & {
  disputeOpen: boolean;
  /** Why the seller terms hold the sale, if they do. */
  termsHeldReason: string | null;
};

/** Why a waiting sale does not join: a join blocker, or its payment's day is not recorded. */
export type PendingSaleBlocker = JoinBlocker | { code: "payment_date_unknown" };

export type PendingSaleDecision =
  | { joins: true; paidOn: string; clearedOn: string; payBy: string }
  | { joins: false; blockers: PendingSaleBlocker[] };

/**
 * Whether a waiting sale joins the open payout on `today`. A sale whose payment day is unknown does
 * not join (it is listed as not preparable), because its pay-by date would be a guess.
 */
export function evaluatePendingSale(
  sale: PendingSaleFacts,
  settings: PayoutClearingSettings,
  today: string,
): PendingSaleDecision {
  const clearing = pendingSaleClearing(sale, settings);
  // No recorded capture (or received) moment: the day its hold counts from is not known, and a
  // pay-by date from a guessed one would be wrong, so the sale is not prepared.
  if (clearing === null) return { joins: false, blockers: [{ code: "payment_date_unknown" }] };
  const decision = evaluateJoin(
    { clearing, disputeOpen: sale.disputeOpen, termsHeldReason: sale.termsHeldReason },
    today,
  );
  if (!decision.joins) return decision;
  if (clearing.status !== "ok") return { joins: false, blockers: [] };
  return {
    joins: true,
    paidOn: clearing.paidOn,
    clearedOn: clearing.clearedOn,
    payBy: clearing.payBy,
  };
}

export type ScheduledPayoutFacts = FreezeFacts & { payoutId: string };

export type OpenPayoutPosition =
  | { state: "none" }
  | { state: "open"; payoutId: string }
  | { state: "frozen"; payoutId: string }
  | { state: "needs_combining"; payoutIds: string[] };

/**
 * Where a seller's scheduled payouts stand. At most one is allowed; more than one is a leftover
 * from before the one-open-payout rule and is combined by the reviewed backfill, never here. A
 * payout that is frozen (an approval to pay outside Stripe in force, or a transfer whose outcome
 * is unknown) takes no line and loses none.
 */
export function openPayoutPosition(
  scheduled: ReadonlyArray<ScheduledPayoutFacts>,
): OpenPayoutPosition {
  const open = scheduled.filter((payout) => payout.status === "scheduled");
  if (open.length === 0) return { state: "none" };
  const [only] = open;
  if (open.length > 1 || !only) {
    return { state: "needs_combining", payoutIds: open.map((payout) => payout.payoutId) };
  }
  return isFrozen(only)
    ? { state: "frozen", payoutId: only.payoutId }
    : { state: "open", payoutId: only.payoutId };
}
