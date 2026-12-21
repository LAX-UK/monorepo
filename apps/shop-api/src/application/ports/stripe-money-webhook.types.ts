export type StripeMoneyWebhookOutcome = "processed" | "duplicate" | "ignored" | "not_applicable";

export type StripeRefundWebhookDto = {
  eventId: string;
  stripeRefundId: string;
  paymentIntentId: string;
  amountPence: number;
  status: "succeeded" | "failed" | "pending" | "cancelled";
};

/**
 * How a closed Stripe dispute ended. `won` and `withdrawn` (an inquiry that closed with no dispute,
 * Stripe's `warning_closed`) release the payout hold. `lost` claws back. `review` covers
 * `charge_refunded`, `prevented` (prevention can include an automatic refund to the buyer) and any
 * closing status not recognised: the hold stays until staff have looked.
 */
export type StripeDisputeOutcome = "won" | "lost" | "withdrawn" | "review";

export type StripeDisputeWebhookDto = {
  eventId: string;
  stripeDisputeId: string;
  paymentIntentId: string;
  amountPence: number;
  status: "opened" | "closed";
  outcome?: StripeDisputeOutcome | undefined;
};
