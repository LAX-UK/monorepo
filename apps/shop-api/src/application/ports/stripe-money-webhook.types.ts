export type StripeMoneyWebhookOutcome = "processed" | "duplicate" | "ignored" | "not_applicable";

export type StripeRefundWebhookDto = {
  eventId: string;
  stripeRefundId: string;
  paymentIntentId: string;
  amountPence: number;
  status: "succeeded" | "failed" | "pending" | "cancelled";
};

/**
 * How a closed Stripe dispute ended: `won` and `lost` are the bank's ruling, `withdrawn` means it
 * closed without funds leaving the account (an inquiry that never became a dispute, or one that
 * was prevented), and `refunded` means the charge was refunded, which needs a staff decision.
 */
export type StripeDisputeOutcome = "won" | "lost" | "withdrawn" | "refunded";

export type StripeDisputeWebhookDto = {
  eventId: string;
  stripeDisputeId: string;
  paymentIntentId: string;
  amountPence: number;
  status: "opened" | "closed";
  outcome?: StripeDisputeOutcome | undefined;
};
