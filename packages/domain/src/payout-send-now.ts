import type { Payout, PayoutLine } from "@auction/types";
import { parseMoneyToMinorUnits } from "./money-compare.js";
import { lastTransferOutcomeUnknown } from "./payout-transfer-attempt.js";

/**
 * Sending one payout from the dashboard pays a single sale through one Stripe transfer. A payout
 * at or above this net needs a second person's approval, so it is paid by hand instead. A named
 * constant until the payout settings carry the figure.
 */
export const PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_MINOR = 1_000_000;

/** What staff read on a payout whose seller must be paid by hand because a buyer paid outside Stripe. */
export const PAID_OUTSIDE_STRIPE_REASON =
  "Buyer paid outside Stripe — pay this seller by bank transfer";

/** Why a payout cannot be sent from the dashboard; the first rule that applies wins. */
export type SendNowRefusalCode =
  | "not_scheduled"
  | "outcome_unconfirmed"
  | "several_sales"
  | "no_sale"
  | "needs_second_person"
  | "paid_outside_stripe"
  | "no_source_payment"
  | "adjustment_needs_approval"
  | "credit_needs_approval"
  | "nothing_to_pay"
  | "no_stripe_account"
  | "stripe_setup_incomplete";

export type SendNowFacts = {
  payout: Pick<Payout, "status" | "failureReason" | "netAmount">;
  lines: ReadonlyArray<Pick<PayoutLine, "kind" | "amount" | "paymentId">>;
  /** A sale on the payout was paid by the buyer outside Stripe. */
  paidOutsideStripe: boolean;
  /** The seller's Stripe account: whether one exists and can receive transfers now. */
  destination: { hasAccount: boolean; ready: boolean };
};

export type SendNowRefusal = {
  code: SendNowRefusalCode;
  /** What staff read, in plain words. */
  message: string;
};

export type SendNowDecision = { ok: true } | { ok: false; refusal: SendNowRefusal };

const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

function pounds(minor: number): string {
  return money.format(minor / 100);
}

/** "£10,000.00", the net at which sending needs a second person. */
export const PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_LABEL = pounds(
  PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_MINOR,
);

export const PAY_BY_HAND_ADVICE =
  "Pay it by bank transfer, then use Mark paid with the bank reference so it can't be paid again.";

function refuse(code: SendNowRefusalCode, message: string): SendNowDecision {
  return { ok: false, refusal: { code, message } };
}

function netMinor(payout: Pick<Payout, "netAmount">): number {
  return Number(parseMoneyToMinorUnits(payout.netAmount));
}

/** What the lines of one kind add to the payout beyond what the buyers paid, when above zero. */
function positiveMinor(lines: SendNowFacts["lines"], kind: "adjustment" | "other"): number {
  return lines
    .filter(
      (line) => line.kind !== "sale" && (line.kind === "adjustment") === (kind === "adjustment"),
    )
    .map((line) => Number(parseMoneyToMinorUnits(line.amount)))
    .filter((amount) => amount > 0)
    .reduce((sum, amount) => sum + amount, 0);
}

/**
 * Whether a payout can be sent from the dashboard now: exactly one sale, a net below the approval
 * threshold, a buyer who paid through Stripe, no adjustment waiting for a second person, and a
 * seller who can receive a transfer. Pure: the caller reads the facts, so the API, the preview
 * and the tests share one rule.
 */
export function evaluateSendNow(facts: SendNowFacts): SendNowDecision {
  const { payout, lines } = facts;
  if (payout.status !== "scheduled") {
    return refuse("not_scheduled", "Only a payout that is waiting to be paid can be sent.");
  }
  if (lastTransferOutcomeUnknown(payout)) {
    return refuse(
      "outcome_unconfirmed",
      "Stripe has not confirmed the last transfer for this payout. Check it in Stripe before paying it again.",
    );
  }
  const sales = lines.filter((line) => line.kind === "sale").length;
  if (sales === 0) {
    return refuse("no_sale", "This payout has no sale to pay.");
  }
  if (sales > 1) {
    return refuse(
      "several_sales",
      `Send now pays one sale at a time. This payout has ${sales} sales. ${PAY_BY_HAND_ADVICE}`,
    );
  }
  if (netMinor(payout) >= PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_MINOR) {
    return refuse(
      "needs_second_person",
      `Payouts at or above ${PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_LABEL} need a second person. ${PAY_BY_HAND_ADVICE}`,
    );
  }
  if (facts.paidOutsideStripe) {
    return refuse("paid_outside_stripe", PAID_OUTSIDE_STRIPE_REASON);
  }
  // The transfer is funded by the sale's own buyer payment: a sale that has none (a private-sale
  // deal) cannot be paid from one.
  if (lines.some((line) => line.kind === "sale" && !line.paymentId)) {
    return refuse(
      "no_source_payment",
      `This sale isn't tied to a buyer's card payment, so Stripe can't pay it from one. ${PAY_BY_HAND_ADVICE}`,
    );
  }
  // Money added to the payout that no buyer paid for is sent from the platform's own balance, so
  // it needs a second person: a positive adjustment, or any other positive line that is not a sale.
  const adjustment = positiveMinor(lines, "adjustment");
  if (adjustment > 0) {
    return refuse(
      "adjustment_needs_approval",
      `Adjustment of ${pounds(adjustment)} needs a second person to approve. ${PAY_BY_HAND_ADVICE}`,
    );
  }
  const credit = positiveMinor(lines, "other");
  if (credit > 0) {
    return refuse(
      "credit_needs_approval",
      `Credit of ${pounds(credit)} needs a second person to approve. ${PAY_BY_HAND_ADVICE}`,
    );
  }
  if (netMinor(payout) <= 0) {
    return refuse("nothing_to_pay", "There is nothing to pay on this payout.");
  }
  if (!facts.destination.hasAccount) {
    return refuse("no_stripe_account", "This seller has no Stripe account to send money to.");
  }
  if (!facts.destination.ready) {
    return refuse(
      "stripe_setup_incomplete",
      "The seller's Stripe set-up isn't finished, so they can't receive a transfer yet.",
    );
  }
  return { ok: true };
}
