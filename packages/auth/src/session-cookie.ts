import { betterAuthCookieSource } from "@auction/identity-contracts/cookie-names";

/** Source of the session cookie's name; follows the environment's cookie name prefix. */
function sessionTokenName(): string {
  return betterAuthCookieSource("session_token");
}

/** Every `Set-Cookie` line a response carries. */
export function readResponseSetCookies(response: Response): string[] {
  return typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") ?? ""].filter(Boolean);
}

/** True for the line that ends the browser's session (an empty value or `Max-Age=0`). */
export function isSessionTokenClearCookie(setCookie: string): boolean {
  const name = sessionTokenName();
  if (!new RegExp(`${name}=`).test(setCookie)) return false;
  return /Max-Age=0/i.test(setCookie) || new RegExp(`${name}=;`, "i").test(setCookie);
}

/**
 * The cookie carries `<token>.<signature>`; the session row stores only the token. A token never
 * contains a dot (Better Auth generates it from letters and digits), so everything from the first
 * dot on is the signature. Looking a session up by the signed value would match no row at all.
 */
function unsignedSessionToken(cookieValue: string): string | null {
  let value = cookieValue.trim();
  try {
    value = decodeURIComponent(value);
  } catch {
    // Not percent-encoded; use it as sent.
  }
  const [token] = value.split(".", 1);
  return token ? token : null;
}

/**
 * The session token (without its signature) a response sets for a new sign-in, or null. A line
 * that clears the cookie does not count.
 */
export function readResponseSessionToken(response: Response): string | null {
  const setSessionToken = new RegExp(`(?:^|[\\s,])${sessionTokenName()}=([^;,]*)`);
  for (const setCookie of readResponseSetCookies(response)) {
    if (isSessionTokenClearCookie(setCookie)) continue;
    const value = setSessionToken.exec(setCookie)?.[1];
    if (value) return unsignedSessionToken(value);
  }
  return null;
}

/** The session token (without its signature) a request carries, or null. */
export function readRequestSessionToken(request: Request): string | null {
  const requestSessionToken = new RegExp(`^\\s*${sessionTokenName()}=(.*)$`);
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const value = requestSessionToken.exec(part)?.[1];
    if (value) return unsignedSessionToken(value);
  }
  return null;
}
