/** A captured payment that is on no payout and has no `payment.captured` event. */
export type CapturedPaymentWithoutEvent = {
  paymentId: string;
  /** Its lot's fulfilment record carries a recorded clearance time, the one date a backfill could use. */
  hasClearedAt: boolean;
  /** A bank transfer was recorded as received for it. */
  hasBankTransferEvent: boolean;
  /** It carries a Stripe payment intent or charge. */
  hasStripeReference: boolean;
};

export type CapturedWithoutEventReport = {
  /** Neither a capture event nor a recorded bank transfer: nothing dates them. */
  total: number;
  /** A clearance time exists on the lot's fulfilment record: a backfill could write the event from it. */
  withClearedAt: number;
  /** Nothing dates them: they stay `payment_date_unknown` until staff or a source supplies a date. */
  withoutAnyDate: number;
  paymentIds: string[];
  /**
   * A recorded bank transfer and a Stripe reference, but no capture event: dated by the transfer,
   * yet paid through two routes, so staff should look at which one is the real one.
   */
  stripeAndBankTransfer: { count: number; paymentIds: string[] };
};

/**
 * Counts what stops captured payments from joining a payout: no `payment.captured` event (or recorded
 * bank transfer) to count their hold from. Ids and counts only; a payment's date is never guessed
 * from its row's creation time.
 */
export function reportCapturedWithoutEvent(
  rows: readonly CapturedPaymentWithoutEvent[],
): CapturedWithoutEventReport {
  const undated = rows.filter((row) => !row.hasBankTransferEvent);
  const both = rows.filter((row) => row.hasBankTransferEvent && row.hasStripeReference);
  const withClearedAt = undated.filter((row) => row.hasClearedAt).length;
  return {
    total: undated.length,
    withClearedAt,
    withoutAnyDate: undated.length - withClearedAt,
    paymentIds: undated.map((row) => row.paymentId),
    stripeAndBankTransfer: { count: both.length, paymentIds: both.map((row) => row.paymentId) },
  };
}
