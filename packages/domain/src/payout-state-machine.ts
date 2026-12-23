import type { PayoutStatus } from "@auction/types";
import { lastTransferOutcomeUnknown } from "./payout-transfer-attempt.js";

/**
 * The payout lifecycle: which status may follow which, what freezes a payout, and what a payout's
 * money movements say its status is.
 *
 * Public API:
 * - `PayoutLifecycleStatus`: the stored statuses plus `sending` (Stripe transfers are being
 *   created) and `void` (closed with no money moved).
 * - `PAYOUT_TRANSITIONS`: the table of allowed next statuses; the one place the rules live.
 * - `canPayoutTransition(from, to)` and `payoutTransitionRefusal(from, to)`: whether a move is allowed, and
 *   the plain-words refusal when it is not.
 * - `isFrozen(payout)` / `payoutAcceptsLines(payout)`: a payout that is not open, or whose
 *   outside-Stripe payment is approved, takes no new lines and loses none.
 * - `statusFromDisbursements(disbursements)`: the status the money movements of a send give.
 * - `PayoutDisbursement`: one money movement, shared with the double-pay guard.
 */
export type PayoutLifecycleStatus = PayoutStatus | "sending" | "void";

export const PAYOUT_LIFECYCLE_STATUSES: readonly PayoutLifecycleStatus[] = [
  "scheduled",
  "sending",
  "in_transit",
  "paid",
  "failed",
  "transfer_blocked",
  "reversed",
  "clawback_pending",
  "void",
];

/**
 * What may follow each status:
 * - `scheduled`: sent through Stripe (`sending`), recorded as paid (outside Stripe, or a zero
 *   net), blocked by Stripe, or closed empty. Legacy, until the per-line send replaces the
 *   single-transfer path: straight to `in_transit` or `failed`, and to `clawback_pending` when the
 *   net is negative (retired for new payouts).
 * - `sending`: the transfers settle into `in_transit`, `failed` or `transfer_blocked`; it never
 *   jumps to `paid`, because Stripe confirms transfers only after they exist. When no transfer
 *   was ever created and nothing is left to send (every line held, or the rest nets to nothing),
 *   it ends with no money moved: `void` once its lines have moved to the seller's open payout, or
 *   back to `scheduled` when the seller has none.
 * - `in_transit`: Stripe confirms every transfer (`paid`), refuses one (`failed`) or the money
 *   comes back (`reversed`).
 * - `paid`: reversed in full, or an outside-Stripe payment undone: back to `scheduled`, to
 *   `failed` (a part-sent payout keeps its Stripe transfers) or closed `void` (its lines moved).
 * - `failed`: retried (`sending`), paid by hand for the rest (`paid`) or blocked. Legacy retry on
 *   the single-transfer path: `in_transit`, and `clawback_pending` on a negative net.
 * - `transfer_blocked`: adopted (`in_transit`) or released for retry (`failed`).
 * - `clawback_pending` (legacy, kept for history): recovered (`paid`).
 * - `reversed` and `void`: final.
 */
export const PAYOUT_TRANSITIONS: Readonly<
  Record<PayoutLifecycleStatus, readonly PayoutLifecycleStatus[]>
> = {
  scheduled: [
    "sending",
    "in_transit",
    "paid",
    "failed",
    "transfer_blocked",
    "clawback_pending",
    "void",
  ],
  sending: ["in_transit", "failed", "transfer_blocked", "void", "scheduled"],
  in_transit: ["paid", "failed", "reversed"],
  paid: ["reversed", "scheduled", "failed", "void"],
  failed: ["sending", "in_transit", "paid", "transfer_blocked", "clawback_pending"],
  transfer_blocked: ["in_transit", "failed"],
  reversed: [],
  clawback_pending: ["paid"],
  void: [],
};

export function canPayoutTransition(
  from: PayoutLifecycleStatus,
  to: PayoutLifecycleStatus,
): boolean {
  return PAYOUT_TRANSITIONS[from].includes(to);
}

export type PayoutTransitionRefusal = {
  code: "final_status" | "not_allowed";
  message: string;
};

/** Why a status cannot follow another; `null` when it can. */
export function payoutTransitionRefusal(
  from: PayoutLifecycleStatus,
  to: PayoutLifecycleStatus,
): PayoutTransitionRefusal | null {
  if (canPayoutTransition(from, to)) return null;
  if (PAYOUT_TRANSITIONS[from].length === 0) {
    return {
      code: "final_status",
      message: `A ${from === "void" ? "closed" : "reversed"} payout cannot change.`,
    };
  }
  return { code: "not_allowed", message: `A payout that is ${from} cannot become ${to}.` };
}

export type FreezeFacts = {
  status: PayoutLifecycleStatus;
  failureReason: string | null;
  /** An approval to pay outside Stripe is in force (not withdrawn, payment not yet recorded). */
  outsideStripeApproved: boolean;
};

/**
 * A frozen payout takes no new line and loses none: the approved or sent amount is the amount
 * paid. Frozen means not open, an approval to pay outside Stripe in force, or a transfer whose
 * outcome Stripe has not confirmed.
 */
export function isFrozen(payout: FreezeFacts): boolean {
  return (
    payout.status !== "scheduled" ||
    payout.outsideStripeApproved ||
    lastTransferOutcomeUnknown(payout)
  );
}

/** A payout takes new lines only while it is not frozen. */
export function payoutAcceptsLines(payout: FreezeFacts): boolean {
  return !isFrozen(payout);
}

export type DisbursementMethod = "stripe" | "outside_stripe";
export type DisbursementStatus = "pending" | "created" | "failed" | "outcome_unknown";

/** One money movement towards a payout: a Stripe transfer for one line, or a payment by hand. */
export type PayoutDisbursement = {
  id: string;
  method: DisbursementMethod;
  /** The sale line a Stripe transfer pays; `null` for the adjustment transfer or a hand payment. */
  lineId: string | null;
  status: DisbursementStatus;
  amountMinor: number;
};

export type SendOutcomeOptions = {
  /** Every line was held at send time, or what is left to send nets to nothing. */
  nothingLeftToSend?: boolean;
  /** The seller has another open payout the lines can move to. */
  sellerHasOpenPayout?: boolean;
};

/**
 * The status a payout's Stripe transfers give it while it is being sent: `sending` while any is
 * pending or its outcome unknown (nothing is decided until Stripe says), `failed` when none is
 * in flight and any was refused, and `in_transit` when every one was created. A payout with no
 * Stripe transfer yet stays `sending`, unless there is nothing left to send: it then ends with no
 * money moved, `void` (its lines moved to the seller's open payout) or `scheduled` (the seller
 * has no other open payout). A payout with any Stripe transfer never takes those two.
 */
export function statusFromDisbursements(
  disbursements: ReadonlyArray<Pick<PayoutDisbursement, "method" | "status">>,
  options: SendOutcomeOptions = {},
): "sending" | "in_transit" | "failed" | "void" | "scheduled" {
  const stripe = disbursements.filter((item) => item.method === "stripe");
  if (stripe.length === 0) {
    if (!options.nothingLeftToSend) return "sending";
    return options.sellerHasOpenPayout ? "void" : "scheduled";
  }
  if (stripe.some((item) => item.status === "pending" || item.status === "outcome_unknown")) {
    return "sending";
  }
  if (stripe.some((item) => item.status === "failed")) return "failed";
  return "in_transit";
}
