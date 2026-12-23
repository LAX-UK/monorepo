/**
 * Marks a `/login` error landing that left a sign-in under way (a callback that did not match it).
 * The browser's session cookie belongs to that sign-in, so the cookie fast path must not run.
 *
 * Kept as plain data (no imports) so client components can carry the flag forward.
 */
export const SIGN_IN_KEPT_PARAM = { name: "sign_in", value: "kept" } as const;
