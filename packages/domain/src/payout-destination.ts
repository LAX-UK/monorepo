/**
 * Whether a seller's Stripe account can receive a transfer now. One rule for the send-now check
 * and for payout readiness: `stripeDestinationProblem` returns what is wrong, or null when the
 * seller can be paid with Stripe.
 */
export type StripeDestination = { hasAccount: boolean; ready: boolean };

export type StripeDestinationProblem = {
  code: "no_stripe_account" | "stripe_setup_incomplete";
  message: string;
};

export function stripeDestinationProblem(
  destination: StripeDestination,
): StripeDestinationProblem | null {
  if (!destination.hasAccount) {
    return {
      code: "no_stripe_account",
      message: "This seller has no Stripe account to send money to.",
    };
  }
  if (!destination.ready) {
    return {
      code: "stripe_setup_incomplete",
      message: "The seller's Stripe set-up isn't finished, so they can't receive a transfer yet.",
    };
  }
  return null;
}
