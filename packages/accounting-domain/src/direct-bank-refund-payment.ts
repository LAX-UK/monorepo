import type { Pence } from "./money.js";

/**
 * What a bank refund may take from one payment, whatever the credit note says: the money actually
 * received, less what has already gone back (other live refund requests on the payment) and what a
 * re-invoice took over for a new invoice. A part-payment of 1,000 on a 4,500 invoice can be refunded
 * 1,000 at most, even when the credit note that cancelled the invoice is for 4,500.
 */
export interface PaymentRefundBasis {
  /** Pence received on the payment: captured in full, or the part a bank transfer delivered. */
  readonly receivedPence: number;
  /** Pence of other live bank refunds on the payment (requested, approved or recorded). */
  readonly otherRefundsPence: number;
  /** Pence of the received money a re-invoice moved to a following invoice's payment. */
  readonly movedToReinvoicePence: number;
}

/** What is left on the payment to refund; never negative. */
export function paymentRefundablePence(basis: PaymentRefundBasis): Pence {
  const left = basis.receivedPence - basis.otherRefundsPence - basis.movedToReinvoicePence;
  return Math.max(0, Math.trunc(left));
}

/** The most one refund may be: the smaller of what the credit note and the payment have left. */
export function refundCapPence(creditNoteLeftPence: number, payment: PaymentRefundBasis): Pence {
  return Math.max(0, Math.min(creditNoteLeftPence, paymentRefundablePence(payment)));
}
