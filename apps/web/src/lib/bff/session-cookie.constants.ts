/** Shared Bid BFF cookie identifiers — safe for middleware (no Node crypto/redis deps). */
import { cookieName } from "@auction/identity-contracts/cookie-names";

export const BID_SESSION_COOKIE_NAMES = [
  cookieName("lax-bid-session"),
  cookieName("__Host-lax-bid-session"),
] as const;

/** base64url encoding of 32 random bytes — must match {@link generateSessionId}. */
export const BID_SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isBidSessionId(value: string | null | undefined): value is string {
  return typeof value === "string" && BID_SESSION_ID_PATTERN.test(value);
}

export function parseBidSessionId(value: string | null | undefined): string | null {
  return isBidSessionId(value) ? value : null;
}

export function bidSessionCookieUsesSecureTransport(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "production" && env.ALLOW_HTTP_COOKIES !== "true";
}

export function getBidSessionCookieName(env: NodeJS.ProcessEnv = process.env): string {
  return bidSessionCookieUsesSecureTransport(env)
    ? cookieName("__Host-lax-bid-session")
    : cookieName("lax-bid-session");
}

/**
 * Cookie names the BFF accepts a session id from, most preferred first. Over HTTPS only the
 * `__Host-` cookie the writer sets is read; the plain name is honoured only when the app is
 * configured for non-HTTPS local dev/test (the same switch {@link getBidSessionCookieName} uses).
 */
export function readableBidSessionCookieNames(
  env: NodeJS.ProcessEnv = process.env,
): readonly string[] {
  const preferredName = getBidSessionCookieName(env);
  if (bidSessionCookieUsesSecureTransport(env)) return [preferredName];
  return [preferredName, ...BID_SESSION_COOKIE_NAMES.filter((name) => name !== preferredName)];
}

/** Reads the active BFF session id from the cookie names valid for this runtime. */
export function readBidSessionIdFromStore(
  store: {
    get(name: string): { value: string } | undefined;
  },
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  for (const name of readableBidSessionCookieNames(env)) {
    const id = parseBidSessionId(store.get(name)?.value);
    if (id) return id;
  }
  return null;
}
