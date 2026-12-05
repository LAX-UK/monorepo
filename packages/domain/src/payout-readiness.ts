import { poundsLabel, requiresSecondPerson } from "./payout-amounts.js";
import { type StripeDestination, stripeDestinationProblem } from "./payout-destination.js";
import { APPROVED_OUTSIDE_STRIPE_MESSAGE } from "./payout-messages.js";
import { PAID_OUTSIDE_STRIPE_REASON } from "./payout-send-now.js";
import { lastTransferOutcomeUnknown } from "./payout-transfer-attempt.js";

/**
 * Whether a payout is ready to pay, and every reason it is not. Derived, never stored: it changes
 * with time and with other records.
 *
 * Public API: `payoutReadiness(facts, settings, mode)` returns `{ ready: true }` or
 * `{ ready: false, reasons }` with one reason per check that fails, in the order staff read them.
 * `mode` is how the payout would be paid: `stripe` also needs a destination that can receive
 * transfers and no buyer who paid outside Stripe; `outside_stripe` needs neither, so a seller
 * without Stripe can still be ready to pay by hand. Held lines belong to no payout, so none of
 * these checks sees them.
 */
export type PayoutPayMode = "stripe" | "outside_stripe";

export type ReadinessLine = {
  id: string;
  kind: string;
  amountMinor: number;
  /** "lot 17"; used in the wording staff read. */
  lotLabel: string | null;
  /** The payment has a dispute open or waiting for allocation. */
  disputeOpen: boolean;
  /** The buyer refund pending on the payment, in pence; `null` when none. */
  refundInFlightMinor: number | null;
  /** Why the seller terms hold this sale (unsigned agreement, VAT treatment not set). */
  termsHeldReason: string | null;
  /** The buyer paid this sale outside Stripe (no charge, no intent). */
  paidOutsideStripe: boolean;
  /** A second person approved this line (positive non-sale lines). */
  approved: boolean;
};

export type ReadinessFacts = {
  status: string;
  failureReason: string | null;
  /** Net after money brought forward, in pence. */
  netMinor: number;
  lines: ReadonlyArray<ReadinessLine>;
  destination: StripeDestination;
  /**
   * The ways of paying a second person has approved, while the approval is in force. An approval
   * to pay outside Stripe never satisfies the check for paying with Stripe, and the reverse.
   */
  approvedModes: ReadonlyArray<PayoutPayMode>;
};

export type ReadinessSettings = { fourEyesThresholdMinor: number };

export type ReadinessReasonCode =
  | "not_open"
  | "dispute_open"
  | "sale_held"
  | "nothing_to_pay"
  | "no_stripe_account"
  | "stripe_setup_incomplete"
  | "paid_outside_stripe"
  | "approved_outside_stripe"
  | "refund_in_flight"
  | "adjustment_not_approved"
  | "approval_needed";

export type ReadinessReason = {
  code: ReadinessReasonCode;
  /** What staff read. */
  message: string;
  lineId?: string;
};

export type Readiness = { ready: true } | { ready: false; reasons: ReadinessReason[] };

const lotOf = (line: ReadinessLine) => line.lotLabel ?? "a lot";
const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function lineReasons(lines: ReadinessLine[], mode: PayoutPayMode): ReadinessReason[] {
  const reasons: ReadinessReason[] = [];
  for (const line of lines) {
    if (line.disputeOpen) {
      reasons.push({
        code: "dispute_open",
        message: `Dispute open on ${lotOf(line)}`,
        lineId: line.id,
      });
    }
  }
  for (const line of lines) {
    if (line.termsHeldReason !== null) {
      reasons.push({
        code: "sale_held",
        message: `${sentenceCase(lotOf(line))} is held: ${line.termsHeldReason}`,
        lineId: line.id,
      });
    }
  }
  if (mode === "stripe" && lines.some((line) => line.paidOutsideStripe)) {
    reasons.push({ code: "paid_outside_stripe", message: PAID_OUTSIDE_STRIPE_REASON });
  }
  for (const line of lines) {
    if (line.refundInFlightMinor !== null) {
      reasons.push({
        code: "refund_in_flight",
        message: `Refund of ${poundsLabel(line.refundInFlightMinor)} to the buyer of ${lotOf(line)} is still processing`,
        lineId: line.id,
      });
    }
  }
  for (const line of lines) {
    if (line.kind !== "sale" && line.amountMinor > 0 && !line.approved) {
      reasons.push({
        code: "adjustment_not_approved",
        message: `${line.kind === "adjustment" ? "Adjustment" : "Credit"} of ${poundsLabel(line.amountMinor)} needs a second person to approve`,
        lineId: line.id,
      });
    }
  }
  return reasons;
}

/**
 * The checks, in the order staff read them: dispute, held sale, positive net, destination (Stripe
 * only), refund in flight, adjustments approved, approval.
 */
export function payoutReadiness(
  facts: ReadinessFacts,
  settings: ReadinessSettings,
  mode: PayoutPayMode = "stripe",
): Readiness {
  const reasons: ReadinessReason[] = [];
  if (facts.status !== "scheduled" || lastTransferOutcomeUnknown(facts)) {
    reasons.push({
      code: "not_open",
      message: "Only a payout that is waiting to be paid can be paid.",
    });
  }
  const perLine = lineReasons([...facts.lines], mode);
  const first = (code: ReadinessReasonCode) => perLine.filter((reason) => reason.code === code);
  reasons.push(...first("dispute_open"), ...first("sale_held"));
  if (facts.netMinor <= 0) {
    reasons.push({
      code: "nothing_to_pay",
      message:
        facts.netMinor < 0
          ? `Nothing to pay: the seller owes ${poundsLabel(-facts.netMinor)}`
          : "Nothing to pay on this payout",
    });
  }
  if (mode === "stripe") {
    const problem = stripeDestinationProblem(facts.destination);
    if (problem) reasons.push({ code: problem.code, message: problem.message });
    reasons.push(...first("paid_outside_stripe"));
    if (facts.approvedModes.includes("outside_stripe")) {
      reasons.push({ code: "approved_outside_stripe", message: APPROVED_OUTSIDE_STRIPE_MESSAGE });
    }
  }
  reasons.push(...first("refund_in_flight"), ...first("adjustment_not_approved"));
  if (
    requiresSecondPerson(facts.netMinor, settings.fourEyesThresholdMinor) &&
    !facts.approvedModes.includes(mode)
  ) {
    reasons.push({ code: "approval_needed", message: "Needs a second person to approve" });
  }
  return reasons.length === 0 ? { ready: true } : { ready: false, reasons };
}
