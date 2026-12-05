/**
 * Wording shared by the payout rules that must say the same thing: readiness and the double-pay
 * guard both refuse Stripe pay while an approval to pay outside Stripe is in force.
 */
export const APPROVED_OUTSIDE_STRIPE_MESSAGE =
  "Approved to pay outside Stripe. Withdraw the approval before paying with Stripe.";
