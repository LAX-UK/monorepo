import type { AtgSsoConfig } from "./white-label-sign-in.config.js";

/** Values the auction platform sends to authorise and expects back on `/signin-sso`. */
export type AuthoriseParams = {
  tenantId: string;
  redirectUrl: string;
  returnUrl: string;
};

export type AuthoriseParamsResult =
  | { ok: true; params: AuthoriseParams }
  | { ok: false; reason: "tenant" | "redirect_url" | "return_url" };

const MAX_URL_LENGTH = 2048;

function parseHttpsUrl(raw: string | undefined): URL | null {
  if (!raw || raw.length > MAX_URL_LENGTH) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

function withoutTrailingSlash(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

/** `redirectUrl` must be our own authorise URL (trailing slash optional, no query). */
function isOurAuthoriseUrl(url: URL, config: AtgSsoConfig): boolean {
  return (
    url.origin === config.authoriseUrl.origin &&
    withoutTrailingSlash(url.pathname) === withoutTrailingSlash(config.authoriseUrl.pathname) &&
    url.search === "" &&
    url.hash === ""
  );
}

function onHost(url: URL | null, hosts: ReadonlySet<string>): URL | null {
  return url !== null && url.port === "" && hosts.has(url.hostname.toLowerCase()) ? url : null;
}

/** The parsed URL when `raw` is https on an allow-listed white-label host, else null. */
export function parseAllowedReturnUrl(raw: string | undefined, config: AtgSsoConfig): URL | null {
  return onHost(parseHttpsUrl(raw), config.returnHosts);
}

/** Sign-out may go back to the white-label site or to the platform's identity host. */
export function parseAllowedLogoutUrl(raw: string | undefined, config: AtgSsoConfig): URL | null {
  const url = parseHttpsUrl(raw);
  return (
    onHost(url, config.returnHosts) ??
    onHost(url, new Set([config.identityUrl.hostname.toLowerCase()]))
  );
}

/**
 * Validates authorise query values. Anything that would let the request send a person, or a
 * token, somewhere other than the configured tenant and white-label hosts is rejected.
 */
export function parseAuthoriseParams(
  query: Record<string, string | undefined>,
  config: AtgSsoConfig,
): AuthoriseParamsResult {
  const tenantId = query.tenantId?.trim();
  if (!tenantId || tenantId !== config.tenantId) return { ok: false, reason: "tenant" };

  const redirect = parseHttpsUrl(query.redirectUrl);
  if (!redirect || !isOurAuthoriseUrl(redirect, config)) {
    return { ok: false, reason: "redirect_url" };
  }

  const returnTo = parseAllowedReturnUrl(query.returnUrl, config);
  if (!returnTo) return { ok: false, reason: "return_url" };

  // Only the values that were checked go on: parsing drops tabs and newlines and reads `\` as
  // `/`, so the raw strings can differ from what passed the checks.
  return { ok: true, params: { tenantId, redirectUrl: redirect.href, returnUrl: returnTo.href } };
}

/** Query string carrying the authorise values unchanged (for the web page and back). */
export function authoriseQuery(params: AuthoriseParams): string {
  return new URLSearchParams({
    tenantId: params.tenantId,
    redirectUrl: params.redirectUrl,
    returnUrl: params.returnUrl,
  }).toString();
}
