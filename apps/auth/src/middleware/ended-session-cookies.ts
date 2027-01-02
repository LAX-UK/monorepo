import type { MiddlewareHandler } from "hono";
import {
  expireSessionCookies,
  hasSessionDataCookie,
  stripBetterAuthSessionCookies,
} from "../container/better-auth-session-cookies.js";

/**
 * The signed cookie cache can still name a sign-in for a few minutes after it has ended. On an
 * authorisation request that would start a code no sign-in can own, and the product would get an
 * error instead of the sign-in page. Reads the sign-in record itself and, when it has ended,
 * treats the browser as signed out and removes its session cookies.
 */
export function createEndedSessionCookieMiddleware(options: {
  /** Reads the sign-in record, never the cookie cache, and never renews it. */
  readSession: (headers: Headers) => Promise<unknown>;
}): MiddlewareHandler {
  return async (c, next) => {
    const cookie = c.req.header("cookie");
    if (c.req.method !== "GET" || !hasSessionDataCookie(cookie)) return next();
    // A failed read changes nothing: the code is still checked against the record when issued.
    const ended = await options.readSession(c.req.raw.headers).then(
      (session) => !session,
      () => false,
    );
    if (!ended) return next();
    const headers = new Headers(c.req.raw.headers);
    headers.set("cookie", stripBetterAuthSessionCookies(cookie));
    c.req.raw = new Request(c.req.raw, { headers });
    await next();
    for (const expired of expireSessionCookies(cookie)) {
      c.header("set-cookie", expired, { append: true });
    }
  };
}
