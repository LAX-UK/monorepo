/**
 * Wording shared by the payout rules that must say the same thing: readiness and the double-pay
 * guard both refuse Stripe pay while an approval to pay outside Stripe is in force.
 */
export const APPROVED_OUTSIDE_STRIPE_MESSAGE =
  "Approved to pay outside Stripe. Withdraw the approval before paying with Stripe.";

/** What staff read when a buyer on a payout paid outside Stripe: Stripe can never pay that sale. */
export const PAID_OUTSIDE_STRIPE_MESSAGE =
  "A buyer on this payout paid outside Stripe. Pay this seller by bank transfer, or move that lot to the next payout.";

/** What staff read while a transfer's outcome is not confirmed. Said once, wherever it is needed. */
export const OUTCOME_UNKNOWN_MESSAGE =
  "We couldn't confirm every transfer with Stripe. Check the payout in Stripe, and don't pay it another way until it's settled.";
