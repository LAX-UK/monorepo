/**
 * How a Stripe error from creating a seller transfer is read.
 *
 * Public API:
 * - `isDefiniteStripeRefusal(error)`: Stripe said, for certain, that this request is not possible,
 *   so no transfer exists and the line may be sent again under a new attempt.
 * - `isBalanceInsufficient(error)`: the refusal was the platform balance being short (matched by
 *   Stripe's error code only, never by its wording).
 *
 * Anything else (a timeout, a lost connection, a server error, a rate limit, a request already in
 * flight under the same key, or an idempotency clash) leaves the outcome unknown: Stripe may hold
 * the transfer, so the line is reconciled, never sent again under a new key.
 */
type StripeErrorShape = { type?: unknown; statusCode?: unknown; code?: unknown };

const NOT_DEFINITE_STATUS: ReadonlySet<number> = new Set([408, 409, 429]);

export function isDefiniteStripeRefusal(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { type, statusCode } = error as StripeErrorShape;
  // A key clash is Stripe saying a request with this key already ran or is running: not a refusal
  // of the transfer. It carries a 4xx status, so it is excluded before the status is read.
  if (type === "StripeIdempotencyError") return false;
  if (type === "StripeInvalidRequestError") return true;
  return (
    typeof statusCode === "number" &&
    statusCode >= 400 &&
    statusCode < 500 &&
    !NOT_DEFINITE_STATUS.has(statusCode)
  );
}

export function isBalanceInsufficient(error: unknown): boolean {
  return (
    !!error &&
    typeof error === "object" &&
    (error as StripeErrorShape).code === "balance_insufficient"
  );
}
