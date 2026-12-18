import { cookieNamePrefix, stripCookieNamePrefix } from "@auction/identity-contracts/cookie-names";

/**
 * The browser's `Cookie` header as the API should read it: the API only ever sees canonical cookie
 * names, so the environment's cookie name prefix is taken off (`lax-test-lax_acting_legal_entity_id`
 * reaches it as `lax_acting_legal_entity_id`). With no prefix configured the header is returned as
 * it is.
 */
export function toApiCookieHeader(browserCookieHeader: string): string {
  if (!cookieNamePrefix()) return browserCookieHeader;
  return browserCookieHeader
    .split(";")
    .map((part) => {
      const pair = part.trim();
      const separator = pair.indexOf("=");
      return separator < 0
        ? pair
        : stripCookieNamePrefix(pair.slice(0, separator)) + pair.slice(separator);
    })
    .filter(Boolean)
    .join("; ");
}
