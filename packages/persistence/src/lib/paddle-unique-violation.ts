/** The keys that make a paddle number unique within a sale. */
export const PADDLE_UNIQUE_CONSTRAINTS = [
  "sale_paddle_sale_id_paddle_number_pk",
  "sale_registration_sale_paddle_uid",
] as const;

const MAX_CAUSE_DEPTH = 4;

/**
 * Detects a Postgres unique violation on one of the sale paddle keys, by constraint name. Other
 * unique violations (the one-held-number-per-registration index, a user or email key) are not a
 * paddle conflict: retrying a fresh pick cannot get past them. The driver error may be wrapped, so
 * the cause chain is followed.
 */
export function isPaddleUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current && typeof current === "object"; depth++) {
    const { code, constraint, cause } = current as {
      code?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    if (String(code) === "23505" && typeof constraint === "string") {
      return (PADDLE_UNIQUE_CONSTRAINTS as readonly string[]).includes(constraint);
    }
    current = cause;
  }
  return false;
}
