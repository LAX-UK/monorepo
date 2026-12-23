import { STRIPE_SOURCE_ACCOUNT_UNKNOWN_COPY } from "@auction/accounting-domain";
import Stripe from "stripe";
import { PaymentProviderError } from "../../lib/errors.js";
import {
  RefundSourceAccountUnknownError,
  RefundSourceCheckFailedError,
} from "../stripe/refund-source-guard.js";

export function paymentProviderErrorFromUnknown(e: unknown): PaymentProviderError {
  if (e instanceof RefundSourceAccountUnknownError) {
    return new PaymentProviderError(STRIPE_SOURCE_ACCOUNT_UNKNOWN_COPY, 409, e.code);
  }
  if (e instanceof RefundSourceCheckFailedError) {
    return new PaymentProviderError(
      "We could not check the account this payment came from, so nothing was refunded. Try again in a moment.",
      503,
      e.code,
    );
  }
  if (e instanceof Stripe.errors.StripeError) {
    const status =
      e.type === "StripeInvalidRequestError" || e.type === "StripeCardError" ? 400 : 502;
    return new PaymentProviderError(e.message, status, e.code ?? undefined);
  }
  if (e instanceof Error) {
    return new PaymentProviderError(e.message, 502);
  }
  return new PaymentProviderError("Payment provider error", 502);
}
