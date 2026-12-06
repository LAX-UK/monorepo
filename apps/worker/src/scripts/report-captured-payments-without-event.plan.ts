/** A captured payment that is on no payout and has no event saying when it was captured or received. */
export type CapturedPaymentWithoutEvent = {
  paymentId: string;
  /** Its lot's fulfilment record carries a recorded clearance time, the one date a backfill could use. */
  hasClearedAt: boolean;
};

export type CapturedWithoutEventReport = {
  total: number;
  /** A clearance time exists on the lot's fulfilment record: a backfill could write the event from it. */
  withClearedAt: number;
  /** Nothing dates them: they stay `payment_date_unknown` until staff or a source supplies a date. */
  withoutAnyDate: number;
  paymentIds: string[];
};

/**
 * Counts what stops captured payments from joining a payout: no `payment.captured` event (or recorded
 * bank transfer) to count their hold from. Ids and counts only; a payment's date is never guessed
 * from its row's creation time.
 */
export function reportCapturedWithoutEvent(
  rows: readonly CapturedPaymentWithoutEvent[],
): CapturedWithoutEventReport {
  const withClearedAt = rows.filter((row) => row.hasClearedAt).length;
  return {
    total: rows.length,
    withClearedAt,
    withoutAnyDate: rows.length - withClearedAt,
    paymentIds: rows.map((row) => row.paymentId),
  };
}
