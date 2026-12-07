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
  const { type, statusCode, code } = error as StripeErrorShape;
  // Said before the type is read: a request already running under this key, a timeout, a clash or a
  // rate limit says nothing about whether the transfer exists, whatever type Stripe gives the error
  // (an in-use key arrives as an invalid-request error).
  if (code === "idempotency_key_in_use") return false;
  if (typeof statusCode === "number" && NOT_DEFINITE_STATUS.has(statusCode)) return false;
  if (type === "StripeIdempotencyError") return false;
  if (type === "StripeInvalidRequestError") return true;
  return typeof statusCode === "number" && statusCode >= 400 && statusCode < 500;
}

export function isBalanceInsufficient(error: unknown): boolean {
  return (
    !!error &&
    typeof error === "object" &&
    (error as StripeErrorShape).code === "balance_insufficient"
  );
}
