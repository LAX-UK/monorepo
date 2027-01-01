/**
 * Why a person has to sign in again, when the product that sent them knows. It changes the wording
 * on the hosted sign-in page only; it grants nothing. A product asks with `sign_in_reason` on its
 * authorize request, and any word that is not on this list is ignored.
 *
 * - `session_expired`: this browser held a session with the product and it has since ended.
 */
export const HOSTED_SIGN_IN_REASONS = ["session_expired"] as const;

export type HostedSignInReason = (typeof HOSTED_SIGN_IN_REASONS)[number];

export const HOSTED_SIGN_IN_REASON_PARAM = "sign_in_reason";

export function parseHostedSignInReason(value: unknown): HostedSignInReason | null {
  return typeof value === "string" && (HOSTED_SIGN_IN_REASONS as readonly string[]).includes(value)
    ? (value as HostedSignInReason)
    : null;
}
