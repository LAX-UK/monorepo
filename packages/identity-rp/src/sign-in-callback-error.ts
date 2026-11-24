/**
 * The one wording for a sign-in that failed on the way back from LAX Account (CSW-112). Every
 * product's sign-in error page reads it, so one failure has one sentence everywhere: the product
 * is "LAX Account" (never "LAX Identity"), "session" is not a word people need, and the copy follows
 * the shared rules: contractions, no "Please", "Try again in a moment." for a service that's down.
 */

const SIGN_IN_CALLBACK_ERROR_MESSAGES = {
  access_denied: "You cancelled sign-in, or access wasn’t granted.",
  invalid_state: "Your sign-in timed out or was interrupted. Try again.",
  token_exchange_failed: "Sign-in didn’t finish. Try again.",
  invalid_id_token: "We couldn’t confirm your sign-in. Try again.",
  missing_sid: "We couldn’t keep you signed in. Try again.",
  missing_refresh_token: "We couldn’t keep you signed in. Try again.",
  server_error: "LAX Account isn’t responding right now. Try again in a moment.",
  temporarily_unavailable: "LAX Account isn’t responding right now. Try again in a moment.",
} as const satisfies Record<string, string>;

/** A callback failure the products name; anything else is `"unknown"`. */
export type SignInCallbackErrorReference = keyof typeof SIGN_IN_CALLBACK_ERROR_MESSAGES | "unknown";

/** The sentence for a failure nobody recognises. */
export const SIGN_IN_CALLBACK_FALLBACK_MESSAGE = "We couldn’t complete sign-in. Try again.";

/**
 * The support reference for a callback `reason` query value. Only known reasons come back, so a
 * crafted value never echoes onto the page; a repeated or missing value is `"unknown"`.
 */
export function signInCallbackErrorReference(
  reason: string | readonly string[] | null | undefined,
): SignInCallbackErrorReference {
  const value = typeof reason === "string" ? reason : "";
  return Object.hasOwn(SIGN_IN_CALLBACK_ERROR_MESSAGES, value)
    ? (value as keyof typeof SIGN_IN_CALLBACK_ERROR_MESSAGES)
    : "unknown";
}

/** The sentence for a support reference from `signInCallbackErrorReference`. */
export function signInCallbackErrorMessage(reference: SignInCallbackErrorReference): string {
  return reference === "unknown"
    ? SIGN_IN_CALLBACK_FALLBACK_MESSAGE
    : SIGN_IN_CALLBACK_ERROR_MESSAGES[reference];
}
