import { cookieNamePrefix } from "@auction/identity-contracts/cookie-names";
import type { MiddlewareHandler } from "hono";

/**
 * Better Auth's OIDC provider names its two prompt cookies itself, without the configurable
 * cookie prefix, so they would be shared between environments on one registrable domain. This
 * middleware gives them the environment's cookie name prefix on the wire and hides it from
 * everything behind it: the request reaches Better Auth and the hosted pages with the plain
 * names, and the plain names Better Auth sets leave with the prefix.
 *
 * With no prefix configured it does nothing, so names are exactly what Better Auth sets.
 */
export const OIDC_PROMPT_COOKIE_NAMES = ["oidc_login_prompt", "oidc_consent_prompt"] as const;

function renameRequestCookies(cookieHeader: string, prefix: string): string {
  return cookieHeader
    .split(";")
    .flatMap((part) => {
      const trimmed = part.trim();
      const name = trimmed.slice(0, Math.max(trimmed.indexOf("="), 0));
      // Another environment's cookie (or none of ours): the plain name is never read here.
      if ((OIDC_PROMPT_COOKIE_NAMES as readonly string[]).includes(name)) return [];
      for (const plain of OIDC_PROMPT_COOKIE_NAMES) {
        if (name === `${prefix}${plain}`) return [`${plain}${trimmed.slice(name.length)}`];
      }
      return [trimmed];
    })
    .filter(Boolean)
    .join("; ");
}

function renameSetCookie(setCookie: string, prefix: string): string {
  for (const plain of OIDC_PROMPT_COOKIE_NAMES) {
    if (setCookie.startsWith(`${plain}=`)) return `${prefix}${setCookie}`;
  }
  return setCookie;
}

export function createOidcPromptCookieNameMiddleware(
  prefix: () => string = cookieNamePrefix,
): MiddlewareHandler {
  return async (c, next) => {
    const active = prefix();
    if (active === "") return next();
    const cookie = c.req.raw.headers.get("cookie");
    if (cookie) {
      const headers = new Headers(c.req.raw.headers);
      headers.set("cookie", renameRequestCookies(cookie, active));
      c.req.raw = new Request(c.req.raw, { headers });
    }
    await next();
    const values = c.res.headers.getSetCookie?.() ?? [];
    if (!values.some((value) => renameSetCookie(value, active) !== value)) return;
    c.res.headers.delete("set-cookie");
    for (const value of values) c.res.headers.append("set-cookie", renameSetCookie(value, active));
  };
}
