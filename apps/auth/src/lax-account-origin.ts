/** Where LAX Account lives when the environment does not say. */
export const DEFAULT_LAX_ACCOUNT_ORIGIN = "https://account.lax.bid";

/** The LAX Account origin without a trailing slash, falling back to the default when unset. */
export function resolveLaxAccountOrigin(configured: string | undefined): string {
  return (configured ?? DEFAULT_LAX_ACCOUNT_ORIGIN).replace(/\/+$/, "");
}

/** Where the email-change confirmation links land on LAX Account. */
export function accountEmailChangePage(configured: string | undefined): string {
  return `${resolveLaxAccountOrigin(configured)}/account/email-change`;
}
