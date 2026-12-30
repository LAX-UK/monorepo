/**
 * What the address bar says about how the shopper came back from paying. Stripe adds
 * `redirect_status` (and `payment_intent`) to a return URL after a card check that left the site;
 * a bank check that was closed, cancelled or never finished comes back as `failed` or `canceled`.
 *
 * Only the shopper's browser sets these, so they decide what to *say*, never what the order *is*:
 * the order state comes from shop-api, which moves it only on Stripe's signed notices.
 */
export type CheckoutReturn = { kind: "abandoned_bank_check" } | { kind: "none" };

type Param = string | string[] | undefined;

export type CheckoutReturnParams = {
  redirect_status?: Param;
  payment_intent_status?: Param;
};

/** Redirect results that mean the shopper did not finish the check. */
const ABANDONED_REDIRECT_STATUSES: ReadonlySet<string> = new Set(["failed", "canceled"]);

/** PaymentIntent states that mean a card is still waiting on the shopper, so nothing was taken. */
const UNFINISHED_INTENT_STATUSES: ReadonlySet<string> = new Set([
  "requires_action",
  "requires_payment_method",
]);

function single(value: Param): string {
  return (Array.isArray(value) ? value[0] : value)?.trim().toLowerCase() ?? "";
}

export function parseCheckoutReturn(params: CheckoutReturnParams): CheckoutReturn {
  if (
    ABANDONED_REDIRECT_STATUSES.has(single(params.redirect_status)) ||
    UNFINISHED_INTENT_STATUSES.has(single(params.payment_intent_status))
  ) {
    return { kind: "abandoned_bank_check" };
  }
  return { kind: "none" };
}
