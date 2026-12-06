const TEST_KEY_PREFIX = "sk_test_";

export class NotTestModeKeyError extends Error {
  constructor(reason: string) {
    super(`stripe_transfer_check_refused: ${reason}`);
    this.name = "NotTestModeKeyError";
  }
}

/**
 * The check creates accounts, charges and transfers, so it only ever runs against Stripe test
 * mode. Only a secret key that starts with `sk_test_` passes; live keys, restricted keys and
 * anything else are refused. The message never contains the key.
 */
export function assertTestModeKey(key: string | undefined): string {
  if (key === undefined || key.trim() === "") {
    throw new NotTestModeKeyError("STRIPE_SECRET_KEY is not set.");
  }
  if (!key.startsWith(TEST_KEY_PREFIX) || key.length === TEST_KEY_PREFIX.length) {
    throw new NotTestModeKeyError(
      "STRIPE_SECRET_KEY must be a test-mode secret key (sk_test_...).",
    );
  }
  return key;
}
