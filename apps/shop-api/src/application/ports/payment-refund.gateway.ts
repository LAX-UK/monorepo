export type SubmitRefundCommand = {
  refundId: string;
  paymentIntentId: string;
  amountPence: number;
  idempotencyKey: string;
  /** Which send of this refund this is; 0 for the first, one more after each Stripe failure. */
  generation: number;
};

export type SubmitRefundResult =
  | { ok: true; stripeRefundId: string }
  | { ok: false; retryable: boolean; message: string };

/** What Stripe currently says about a refund it was sent. */
export type StripeRefundState = "pending" | "succeeded" | "failed" | "cancelled";

export type RetrieveRefundResult =
  | { ok: true; state: StripeRefundState }
  | { ok: false; message: string };

export interface PaymentRefundGateway {
  submitRefund(command: SubmitRefundCommand): Promise<SubmitRefundResult>;
  /** Reads a refund back from Stripe, so a retry is decided on Stripe's state, not ours alone. */
  retrieveRefund(stripeRefundId: string): Promise<RetrieveRefundResult>;
}

/** Stripe idempotency key for one send of a refund; generation 0 keeps the original key. */
export function refundSubmitIdempotencyKey(refundId: string, generation: number): string {
  return generation === 0 ? refundId : `${refundId}:retry-${generation}`;
}
