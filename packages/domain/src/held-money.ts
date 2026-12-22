/**
 * What a payment holds and what of it may still be refunded, in pence. One place for the rule, so
 * the staff refund, its pre-check, the retry of a refund that could not be recorded and the
 * manual-review list all agree on it.
 */

/** The money recorded on an invoice: a charge, and what a bank transfer has delivered so far. */
export type HeldMoneyInvoice = {
  stripeChargeId: string | null;
  transferReceivedPence: number;
  /**
   * When money was first applied to the payment held for checks. A succeeded PaymentIntent moved to
   * review may carry no charge id, so this marker says money arrived even then. Left out by a
   * caller that does not read it.
   */
  heldMoneyReceivedAt?: Date | null;
};

/** The charge recorded on the invoice, or null: an empty string is no charge. */
export function invoiceChargeId(invoice: { stripeChargeId: string | null }): string | null {
  return invoice.stripeChargeId === "" ? null : invoice.stripeChargeId;
}

/**
 * Whether money is held on an invoice that was never applied (in review): a charge was recorded,
 * a bank transfer has delivered some of it, or money was marked as applied to the held row (a
 * succeeded intent moved to review without a charge id). A PaymentIntent alone is not money: a
 * checkout writes one before the buyer has paid anything.
 */
export function invoiceHoldsMoney(invoice: HeldMoneyInvoice): boolean {
  return (
    invoiceChargeId(invoice) !== null ||
    invoice.transferReceivedPence > 0 ||
    (invoice.heldMoneyReceivedAt ?? null) !== null
  );
}

/** What Stripe reports on a PaymentIntent, as far as "was any money taken" goes. */
export type IntentMoneyFacts = { status: string; amountReceived: number };

const INTENT_MONEY_MOVING_STATUSES: readonly string[] = [
  "succeeded",
  "processing",
  "requires_capture",
];

/**
 * Whether a PaymentIntent is known to have taken no money: nothing received, and not in a status
 * where money has been or is being taken. Anything else, or anything that cannot be read, counts
 * as money (fail closed).
 */
export function intentShowsNoMoneyReceived(intent: IntentMoneyFacts): boolean {
  return intent.amountReceived === 0 && !INTENT_MONEY_MOVING_STATUSES.includes(intent.status);
}

/** What a refund may still return: what was captured less what was given back, never below zero. */
export function refundableAfterRefunds(capturedPence: number, refundedPence: number): number {
  return Math.max(0, capturedPence - refundedPence);
}

/**
 * What may still be refunded from money held in review, in pence. A charge returns what is left of
 * the payment; with no charge, only what the bank transfer delivered is in Stripe to send back, so
 * a part transfer is refunded up to that part less what was already refunded, and never for the
 * whole invoice: `min(refundable, max(0, transferReceived - alreadyRefunded))`.
 */
export function heldMoneyRefundablePence(
  invoice: HeldMoneyInvoice,
  refundablePence: number,
  refundedPence: number,
): number {
  if (invoiceChargeId(invoice) !== null) return refundablePence;
  return Math.min(refundablePence, Math.max(0, invoice.transferReceivedPence - refundedPence));
}

/**
 * What a staff refund of the payment may still return: the one rule for "what is left". Money
 * that was captured is the payment's amount less what was refunded; money held in review is also
 * limited to what actually arrived. Zero means nothing is left, which is when the payment is
 * refunded in full.
 */
export function paymentRefundLeftPence(
  payment: HeldMoneyInvoice & { status: string },
  capturedPence: number,
  refundedPence: number,
): number {
  const left = refundableAfterRefunds(capturedPence, refundedPence);
  return payment.status === "requires_manual_review"
    ? heldMoneyRefundablePence(payment, left, refundedPence)
    : left;
}
