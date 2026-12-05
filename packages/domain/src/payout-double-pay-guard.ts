import { poundsLabel } from "./payout-amounts.js";
import { APPROVED_OUTSIDE_STRIPE_MESSAGE } from "./payout-messages.js";
import type { PayoutDisbursement, PayoutLifecycleStatus } from "./payout-state-machine.js";
import { lastTransferOutcomeUnknown } from "./payout-transfer-attempt.js";

/**
 * The rules that stop one payout, or one line, being paid twice.
 *
 * Public API:
 * - `lineHasLiveTransfer(lineId, disbursements)`: a line with a Stripe transfer created, being
 *   created, or of unknown outcome. Such a line never moves and is never sent again.
 * - `linesToSend(lineIds, disbursements)`: the sale lines a send or retry may create transfers for.
 * - `evaluateStripePay(facts)`: whether Stripe may be asked to pay the payout now.
 * - `evaluateRecordOutsideStripe(facts)`: whether a payment outside Stripe may be recorded now,
 *   and for what amount (the whole net, or what Stripe has not sent).
 * - `undoOutsideStripe(facts)`: what undoing an outside-Stripe payment does; it touches only that
 *   disbursement, never a created Stripe transfer.
 *
 * Every function is pure: the caller reads the facts under the payout's lock, and applies the
 * decision in the same transaction.
 */
export type GuardRefusalCode =
  | "not_payable_status"
  | "transfer_in_flight"
  | "outcome_unknown"
  | "already_paid_outside_stripe"
  | "approved_outside_stripe"
  | "unsent_lines_unchecked"
  | "live_transfer_exists"
  | "nothing_unsent";

export type GuardRefusal = { code: GuardRefusalCode; message: string };

export const TRANSFER_IN_FLIGHT_MESSAGE =
  "Stripe may still be sending this payout. Wait for it to finish, then try again.";

const LIVE: ReadonlySet<PayoutDisbursement["status"]> = new Set([
  "pending",
  "created",
  "outcome_unknown",
]);

function stripeLive(disbursements: ReadonlyArray<PayoutDisbursement>) {
  return disbursements.filter((item) => item.method === "stripe" && LIVE.has(item.status));
}

/** Whether the line has a Stripe transfer that exists, is being created, or may exist. */
export function lineHasLiveTransfer(
  lineId: string,
  disbursements: ReadonlyArray<PayoutDisbursement>,
): boolean {
  return stripeLive(disbursements).some((item) => item.lineId === lineId);
}

/** The lines a send or retry may create transfers for: none already has a live transfer. */
export function linesToSend(
  lineIds: ReadonlyArray<string>,
  disbursements: ReadonlyArray<PayoutDisbursement>,
): string[] {
  return lineIds.filter((lineId) => !lineHasLiveTransfer(lineId, disbursements));
}

/** A transfer whose outcome Stripe has not confirmed: a disbursement, or the payout's own marker. */
function hasUnknownOutcome(facts: PayGuardFacts): boolean {
  return (
    lastTransferOutcomeUnknown(facts) ||
    facts.disbursements.some((item) => item.status === "outcome_unknown")
  );
}

function hasPendingTransfer(disbursements: ReadonlyArray<PayoutDisbursement>): boolean {
  return disbursements.some((item) => item.method === "stripe" && item.status === "pending");
}

function outsideStripeRecorded(disbursements: ReadonlyArray<PayoutDisbursement>): boolean {
  return disbursements.some((item) => item.method === "outside_stripe");
}

const refuse = (code: GuardRefusalCode, message: string) =>
  ({ ok: false, refusal: { code, message } }) as const;

export type PayGuardFacts = {
  status: PayoutLifecycleStatus;
  failureReason: string | null;
  disbursements: ReadonlyArray<PayoutDisbursement>;
};

export type GuardDecision = { ok: true } | { ok: false; refusal: GuardRefusal };

/** The statuses from which money may start moving: open, or failed with something left to send. */
function payableStatus(status: PayoutLifecycleStatus): boolean {
  return status === "scheduled" || status === "failed";
}

function sharedRefusal(facts: PayGuardFacts): GuardDecision | null {
  if (outsideStripeRecorded(facts.disbursements)) {
    return refuse(
      "already_paid_outside_stripe",
      "Already recorded as paid. Check the payout before doing anything else.",
    );
  }
  if (hasUnknownOutcome(facts)) {
    return refuse("outcome_unknown", TRANSFER_IN_FLIGHT_MESSAGE);
  }
  if (
    hasPendingTransfer(facts.disbursements) ||
    facts.status === "sending" ||
    facts.status === "in_transit" ||
    facts.status === "transfer_blocked"
  ) {
    return refuse("transfer_in_flight", TRANSFER_IN_FLIGHT_MESSAGE);
  }
  if (!payableStatus(facts.status)) {
    return refuse("not_payable_status", "Only a payout that is waiting to be paid can be paid.");
  }
  return null;
}

/**
 * Whether Stripe may be asked to pay the payout. Refused once any payment outside Stripe is
 * recorded or approved, while a transfer is pending, in flight or its outcome unknown (on a
 * disbursement or on the payout), and from any status but open or failed. A failed payout needs something left to send.
 */
export function evaluateStripePay(
  facts: PayGuardFacts & {
    unsentLineIds: ReadonlyArray<string>;
    /** An approval to pay outside Stripe is in force: the bank payment may already have left. */
    outsideStripeApproved: boolean;
  },
): GuardDecision {
  const refusal = sharedRefusal(facts);
  if (refusal) return refusal;
  if (facts.outsideStripeApproved) {
    return refuse("approved_outside_stripe", APPROVED_OUTSIDE_STRIPE_MESSAGE);
  }
  if (
    facts.status === "failed" &&
    linesToSend(facts.unsentLineIds, facts.disbursements).length === 0
  ) {
    return refuse("nothing_unsent", "Every transfer on this payout has already been sent.");
  }
  return { ok: true };
}

export type RecordOutsideStripeFacts = PayGuardFacts & {
  netMinor: number;
  /** Every unsent line was checked against Stripe in this request: no live transfer holds it. */
  unsentLinesCheckedWithStripe: boolean;
};

export type RecordOutsideStripeDecision =
  | { ok: true; amountMinor: number }
  | { ok: false; refusal: GuardRefusal };

/**
 * Whether a payment outside Stripe may be recorded now, and for how much: the whole net, or, on
 * a payout Stripe part-sent, only what Stripe has not sent. Allowed from open, or from failed
 * once every unsent line has been checked against Stripe in the same request.
 */
export function evaluateRecordOutsideStripe(
  facts: RecordOutsideStripeFacts,
): RecordOutsideStripeDecision {
  const refusal = sharedRefusal(facts);
  if (refusal && !refusal.ok) return refusal;
  if (facts.status === "failed" && !facts.unsentLinesCheckedWithStripe) {
    return refuse(
      "unsent_lines_unchecked",
      "Check every unsent transfer with Stripe before paying the rest by hand.",
    );
  }
  const sentMinor = facts.disbursements
    .filter((item) => item.method === "stripe" && item.status === "created")
    .reduce((sum, item) => sum + item.amountMinor, 0);
  const amountMinor = facts.netMinor - sentMinor;
  if (amountMinor <= 0) {
    return refuse(
      "nothing_unsent",
      `Nothing is left to pay: ${poundsLabel(sentMinor)} has already been sent.`,
    );
  }
  return { ok: true, amountMinor };
}

export type UndoOutsideStripeFacts = {
  disbursements: ReadonlyArray<PayoutDisbursement>;
  /** Every line on the payout. */
  lineIds: ReadonlyArray<string>;
  /** The seller already has another open payout. */
  sellerHasOpenPayout: boolean;
};

export type UndoOutsideStripeResult =
  | { ok: false; refusal: GuardRefusal }
  | {
      ok: true;
      /** The only money movements removed. */
      removedDisbursementIds: string[];
      statusAfter: "scheduled" | "failed" | "void";
      /** Lines that go to the seller's open payout; only lines with no live transfer. */
      linesToMove: string[];
    };

/**
 * Undoing a payment recorded outside Stripe removes only that disbursement. Stripe transfers
 * already created stay, and only a line with no live transfer ever moves:
 * - a payout that ever had a Stripe transfer (created, pending, unknown or refused) goes back to
 *   `failed` with the unsent remainder, its lines in place: it froze for Stripe, and a refused
 *   transfer still counts;
 * - a payout that never had one, paid wholly outside Stripe, goes back to `scheduled`, or, when
 *   the seller has another open payout, its lines move there and it is closed `void`.
 */
export function undoOutsideStripe(facts: UndoOutsideStripeFacts): UndoOutsideStripeResult {
  const outside = facts.disbursements.filter((item) => item.method === "outside_stripe");
  if (outside.length === 0) {
    return {
      ok: false,
      refusal: { code: "not_payable_status", message: "No payment outside Stripe is recorded." },
    };
  }
  const removedDisbursementIds = outside.map((item) => item.id);
  if (facts.disbursements.some((item) => item.method === "stripe")) {
    return { ok: true, removedDisbursementIds, statusAfter: "failed", linesToMove: [] };
  }
  if (!facts.sellerHasOpenPayout) {
    return { ok: true, removedDisbursementIds, statusAfter: "scheduled", linesToMove: [] };
  }
  return {
    ok: true,
    removedDisbursementIds,
    statusAfter: "void",
    linesToMove: linesToSend(facts.lineIds, facts.disbursements),
  };
}
