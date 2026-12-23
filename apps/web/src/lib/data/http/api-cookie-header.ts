import { cookieNamePrefix, stripCookieNamePrefix } from "@auction/identity-contracts/cookie-names";

/**
 * Names this platform sets itself: `lax_*` / `lax-*` and Better Auth's `better-auth.*`, with or
 * without a `__Secure-` / `__Host-` marker. With a prefix set, an unprefixed cookie of one of
 * these names belongs to another environment (live sets some with `Domain=.lax.bid`).
 */
const PLATFORM_COOKIE_NAME = /^(?:__(?:Secure|Host)-)?(?:lax[-_]|better-auth\.)/;

/**
 * The browser's `Cookie` header as the API should read it: the API only ever sees canonical cookie
 * names, so the environment's cookie name prefix is taken off (`lax-test-lax_acting_legal_entity_id`
 * reaches it as `lax_acting_legal_entity_id`). With no prefix configured the header is returned as
 * it is.
 *
 * With a prefix set, a cookie without it is not this environment's, and the API takes the first
 * cookie of a name, so such a cookie is dropped when its name is the canonical name of a prefixed
 * cookie in the header (in either order) or is one the platform sets itself. Anything else (for
 * example `_ga`) is passed on as it is.
 */
export function toApiCookieHeader(browserCookieHeader: string): string {
  if (!cookieNamePrefix()) return browserCookieHeader;
  const pairs = browserCookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((pair) => {
      const separator = pair.indexOf("=");
      const name = separator < 0 ? pair : pair.slice(0, separator);
      const canonical = stripCookieNamePrefix(name);
      return { pair, name, canonical, prefixed: canonical !== name };
    });
  const prefixedCanonical = new Set(pairs.filter((p) => p.prefixed).map((p) => p.canonical));
  return pairs
    .filter(
      (p) => p.prefixed || !(prefixedCanonical.has(p.name) || PLATFORM_COOKIE_NAME.test(p.name)),
    )
    .map((p) => p.canonical + p.pair.slice(p.name.length))
    .join("; ");
}
