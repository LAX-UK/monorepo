/**
 * Links into LAX Auctions, the auction platform's white-label site. One place decides which
 * addresses count as the site's own, and how a sign-in-first link is put together, so the API,
 * the web app and the auth service agree.
 */

const MAX_LINK_LENGTH = 2048;

/** Where LAX Auctions lives when an environment does not name another host. */
export const ATG_DEFAULT_WHITE_LABEL_URL = "https://auctions.lax.bid";

/** Auth service route that starts a LAX Auctions sign-in (trailing slash as the platform sends it). */
export const ATG_SSO_AUTHORISE_PATH = "/account/authorise/";

/** Where the platform asks to be sent back to after sign-in, as it sends it. */
export const ATG_SSO_CALLBACK_PATH = "/External/Callback";

/** The White Label's origin: the configured one, else the default (also when it is not a URL). */
export function whiteLabelBaseUrl(configured: string | null | undefined): URL {
  try {
    return new URL(configured?.trim() || ATG_DEFAULT_WHITE_LABEL_URL);
  } catch {
    return new URL(ATG_DEFAULT_WHITE_LABEL_URL);
  }
}

/**
 * The White Label's host. It is also the tenant the platform names in its sign-in request, so
 * links and sign-in checks read the one value.
 */
export function whiteLabelHost(configured: string | null | undefined): string {
  return whiteLabelBaseUrl(configured).hostname;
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
  // A backslash reads as a slash to browsers but not to every parser: never accept one.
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
  // "//host" reads as another site once handed on as a path; auth refuses it the same way.
  if (url.pathname.startsWith("//")) return null;
  url.hash = "";
  return url.href;
}

/** The path and query of a white-label link: what the platform is asked to land on after sign-in. */
export function whiteLabelReturnPath(link: string): string {
  const url = new URL(link);
  return `${url.pathname}${url.search}`;
}

export type AtgSignInFirstLink = {
  /** Origin of the auth service, without a trailing slash. */
  authBaseUrl: string;
  /** The white-label tenant: the white-label host (see `whiteLabelHost`). */
  tenantId: string;
  /** A path on the white-label site, for example `/auctions/9846/laxc10004`. */
  returnPath: string;
};

/**
 * The auth service's authorise address with the three values the platform itself sends: the
 * tenant, its callback path, and the page to land on. A signed-in person passes straight
 * through; anyone else signs in first.
 */
export function buildAtgSignInFirstUrl(link: AtgSignInFirstLink): string {
  const query = new URLSearchParams({
    tenantId: link.tenantId,
    redirectUrl: `${ATG_SSO_CALLBACK_PATH}?${new URLSearchParams({ tenantId: link.tenantId })}`,
    returnUrl: link.returnPath,
  });
  return `${link.authBaseUrl}${ATG_SSO_AUTHORISE_PATH}?${query}`;
}
