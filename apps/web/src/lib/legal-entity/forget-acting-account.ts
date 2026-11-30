/**
 * The account choice belongs to one signed-in person. It is forgotten when that person's session
 * ends (sign-out in another tab, expiry, a back-channel logout) or another person takes the
 * browser, so the next sign-in starts from the account the profile restores, never from this
 * browser's old choice.
 */
export function shouldForgetActingAccount(
  previousUserId: string | null,
  nextUserId: string | null,
): boolean {
  return previousUserId !== null && previousUserId !== nextUserId;
}
