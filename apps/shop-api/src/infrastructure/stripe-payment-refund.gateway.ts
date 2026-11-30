import Stripe from "stripe";
import type {
  PaymentRefundGateway,
  RetrieveRefundResult,
  SubmitRefundCommand,
  SubmitRefundResult,
} from "../application/ports/payment-refund.gateway.js";

export function createStripePaymentRefundGateway(input: {
  secretKey: string | undefined;
}): PaymentRefundGateway {
  const stripe = input.secretKey !== undefined ? new Stripe(input.secretKey) : null;

  return {
    async submitRefund(command: SubmitRefundCommand): Promise<SubmitRefundResult> {
      if (!stripe) {
        return { ok: false, retryable: false, message: "Stripe is not configured" };
      }
      try {
        const refund = await stripe.refunds.create(
          {
            payment_intent: command.paymentIntentId,
            amount: command.amountPence,
            metadata: {
              app: "shop",
              shop_refund_id: command.refundId,
              shop_refund_generation: String(command.generation),
            },
          },
          { idempotencyKey: command.idempotencyKey },
        );
        return { ok: true, stripeRefundId: refund.id };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Stripe refund failed";
        const retryable =
          err instanceof Stripe.errors.StripeConnectionError ||
          err instanceof Stripe.errors.StripeRateLimitError;
        return { ok: false, retryable, message };
      }
    },

    async retrieveRefund(stripeRefundId: string): Promise<RetrieveRefundResult> {
      if (!stripe) return { ok: false, message: "Stripe is not configured" };
      try {
        const refund = await stripe.refunds.retrieve(stripeRefundId);
        switch (refund.status) {
          case "succeeded":
            return { ok: true, state: "succeeded" };
          case "failed":
            return { ok: true, state: "failed" };
          case "canceled":
            return { ok: true, state: "cancelled" };
          default:
            // pending, requires_action, or a status Stripe adds later: not settled, so not retryable.
            return { ok: true, state: "pending" };
        }
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : "Stripe lookup failed" };
      }
    },
  };
}
