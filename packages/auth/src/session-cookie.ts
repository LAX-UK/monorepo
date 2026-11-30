const SESSION_TOKEN_NAME = "(?:__Secure-)?better-auth\\.session_token";
const SET_SESSION_TOKEN = new RegExp(`(?:^|[\\s,])${SESSION_TOKEN_NAME}=([^;,]*)`);
const REQUEST_SESSION_TOKEN = new RegExp(`^\\s*${SESSION_TOKEN_NAME}=(.*)$`);
const CLEARED_SESSION_TOKEN = new RegExp(`${SESSION_TOKEN_NAME}=;`, "i");

/** Every `Set-Cookie` line a response carries. */
export function readResponseSetCookies(response: Response): string[] {
  return typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") ?? ""].filter(Boolean);
}

/** True for the line that ends the browser's session (an empty value or `Max-Age=0`). */
export function isSessionTokenClearCookie(setCookie: string): boolean {
  if (!new RegExp(`${SESSION_TOKEN_NAME}=`).test(setCookie)) return false;
  return /Max-Age=0/i.test(setCookie) || CLEARED_SESSION_TOKEN.test(setCookie);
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
  for (const setCookie of readResponseSetCookies(response)) {
    if (isSessionTokenClearCookie(setCookie)) continue;
    const value = SET_SESSION_TOKEN.exec(setCookie)?.[1];
    if (value) return unsignedSessionToken(value);
  }
  return null;
}

/** The session token (without its signature) a request carries, or null. */
export function readRequestSessionToken(request: Request): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const value = REQUEST_SESSION_TOKEN.exec(part)?.[1];
    if (value) return unsignedSessionToken(value);
  }
  return null;
}
