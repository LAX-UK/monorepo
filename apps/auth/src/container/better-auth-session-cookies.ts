import { isSessionTokenClearCookie, readResponseSetCookies } from "@auction/auth";
import {
  betterAuthCookiePrefix,
  betterAuthCookieSource,
} from "@auction/identity-contracts/cookie-names";

export { readRequestSessionToken, readResponseSessionToken } from "@auction/auth";

// Built per call: the names follow the environment's cookie name prefix.
const sessionDataCookie = () =>
  new RegExp(`^${betterAuthCookieSource("session_data(?:\\.\\d+)?")}$`);
const sessionTokenCookie = () => new RegExp(`^${betterAuthCookieSource("session_token")}$`);

function stripCookieNames(rawCookie: string | null | undefined, namePattern: RegExp): string {
  if (!rawCookie?.trim()) return "";
  return rawCookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => {
      const separator = part.indexOf("=");
      if (separator <= 0) return Boolean(part);
      const name = part.slice(0, separator);
      return !namePattern.test(name);
    })
    .join("; ");
}

/** Removes session_token and session_data (used in tests). */
export function stripBetterAuthSessionCookies(rawCookie: string | null | undefined): string {
  return stripCookieNames(stripCookieNames(rawCookie, sessionDataCookie()), sessionTokenCookie());
}

export function stripBetterAuthSessionDataCookies(rawCookie: string | null | undefined): string {
  return stripCookieNames(rawCookie, sessionDataCookie());
}

export function hasSessionDataCookie(rawCookie: string | null | undefined): boolean {
  return stripBetterAuthSessionDataCookies(rawCookie) !== (rawCookie?.trim() ?? "");
}

/** `Set-Cookie` values that remove every session cookie the request carried. */
export function expireSessionCookies(rawCookie: string | null | undefined): string[] {
  return (rawCookie ?? "")
    .split(";")
    .map((part) => part.split("=")[0]?.trim() ?? "")
    .filter((name) => sessionTokenCookie().test(name) || sessionDataCookie().test(name))
    .map((name) => `${name}=; Max-Age=0; Path=/${name.startsWith("__Secure-") ? "; Secure" : ""}`);
}

export function buildCookieHeaderForAuthorizationCodeCapture(
  requestCookie: string | null | undefined,
  responseSessionTokenPair: string | null | undefined,
): string {
  let cookie = stripBetterAuthSessionDataCookies(requestCookie);
  if (responseSessionTokenPair) {
    cookie = stripCookieNames(cookie, sessionTokenCookie());
    return cookie ? `${cookie}; ${responseSessionTokenPair}` : responseSessionTokenPair;
  }
  return cookie;
}

function sessionDataClearCookieName(sessionTokenSetCookie: string): string | null {
  const match = sessionTokenSetCookie.match(
    new RegExp(`^((?:__Secure-)?${betterAuthCookiePrefix()})\\.session_token=`),
  );
  if (!match) return null;
  return `${match[1]}.session_data`;
}

export function buildSessionDataClearSetCookies(response: Response): string[] {
  const clears: string[] = [];
  for (const setCookie of readResponseSetCookies(response)) {
    if (!isSessionTokenClearCookie(setCookie)) continue;
    const dataName = sessionDataClearCookieName(setCookie);
    if (!dataName) continue;
    const secure = dataName.startsWith("__Secure-");
    const suffix = secure ? "; Secure" : "";
    clears.push(
      `${dataName}=; Max-Age=0; Path=/${suffix}`,
      `${dataName}.0=; Max-Age=0; Path=/${suffix}`,
    );
  }
  return [...new Set(clears)];
}

export function withSessionDataClearedOnLogout(response: Response, path: string): Response {
  const logoutPath = path.endsWith("/sign-out") || path.endsWith("/oauth2/endsession");
  if (!logoutPath) return response;
  const extra = buildSessionDataClearSetCookies(response);
  if (extra.length === 0) return response;
  const headers = new Headers(response.headers);
  for (const cookie of extra) {
    headers.append("set-cookie", cookie);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * True when this response completes a sign-in that began with the password: the library answers
 * the real challenge by expiring the pending `two_factor` cookie. A stale or forged cookie on a
 * request that verifies a code for an existing session (enrolment) is not expired, so it never
 * counts, and the cookie's presence on the request alone decides nothing.
 */
export function completesTwoFactorChallenge(response: Response): boolean {
  return readResponseSetCookies(response).some(
    (setCookie) =>
      new RegExp(`^\\s*${betterAuthCookieSource("two_factor")}=`).test(setCookie) &&
      (/Max-Age=0/i.test(setCookie) || /^[^=]*=\s*;/.test(setCookie)),
  );
}

/** The request's headers with the session cookie the response just set, so a lookup sees the new sign-in. */
export function headersWithResponseSessionCookie(request: Request, response: Response): Headers {
  const headers = new Headers(request.headers);
  const responseSessionCookie = readResponseSetCookies(response)
    .map(
      (cookie) =>
        new RegExp(`(${betterAuthCookieSource("session_token")}=[^;,]+)`).exec(cookie)?.[1],
    )
    .find(Boolean);
  headers.set(
    "cookie",
    buildCookieHeaderForAuthorizationCodeCapture(
      headers.get("cookie"),
      responseSessionCookie ?? null,
    ),
  );
  return headers;
}

/** The response with one more Set-Cookie line; the body is passed through untouched. */
export function withAppendedSetCookie(response: Response, setCookie: string): Response {
  const headers = new Headers(response.headers);
  headers.append("set-cookie", setCookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
