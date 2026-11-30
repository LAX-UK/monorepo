/**
 * Links into LAX Auctions, the auction platform's white-label site. One place decides which
 * addresses count as the site's own, so the API and the web app agree. The sign-in-first link
 * itself belongs to the auctions sign-in contract in `@auction/identity-contracts`.
 */

const MAX_LINK_LENGTH = 2048;

/** Where LAX Auctions lives when an environment does not name another host. */
export const ATG_DEFAULT_WHITE_LABEL_URL = "https://auctions.lax.bid";

/** The White Label's address: the configured one, or the default when it is unset or unreadable. */
export function resolveWhiteLabelUrl(configured: string | null | undefined): URL {
  try {
    return new URL(configured?.trim() || ATG_DEFAULT_WHITE_LABEL_URL);
  } catch {
    return new URL(ATG_DEFAULT_WHITE_LABEL_URL);
  }
}

/** The White Label's host: the one host a sale link may be on, and the sign-in tenant. */
export function whiteLabelHost(configured: string | null | undefined): string {
  return resolveWhiteLabelUrl(configured).hostname;
}

/**
 * A sale link entered by staff, normalised, or null. It must be https on the white-label host
 * itself (no other host, port or credentials), so a link can never send anyone elsewhere.
 */
export function parseWhiteLabelSaleLink(
  raw: string | null | undefined,
  whiteLabelHost: string,
): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.length > MAX_LINK_LENGTH) return null;
  // A backslash reads as a slash to some parsers and as userinfo to others: refuse it outright.
  if (trimmed.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (url.hostname.toLowerCase() !== whiteLabelHost.toLowerCase()) return null;
  if (url.pathname === "/" && url.search === "") return null;
  // "//host" reads as another site once it is used as a path.
  if (url.pathname.startsWith("//")) return null;
  url.hash = "";
  return url.href;
}

/** The path and query of a white-label link: what the platform is asked to land on after sign-in. */
export function whiteLabelReturnPath(link: string): string {
  const url = new URL(link);
  return `${url.pathname}${url.search}`;
}
