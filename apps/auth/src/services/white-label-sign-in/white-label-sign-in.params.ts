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

/** Control characters and backslashes, which URL parsing would silently drop or rewrite. */
function hasUnsafeCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f || char === "\\") return true;
  }
  return false;
}

/**
 * A same-site path as the live white-label site sends it (`/External/Callback?...` for
 * `redirectUrl`, a page path for `returnUrl`). It is only handed back to the platform inside
 * the `/signin-sso` redirect, so it can't send anyone to another site. Returned as path + query.
 */
function resolveSameSite(raw: string, base: URL): URL | null {
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return null;
  if (hasUnsafeCharacter(raw)) return null;
  try {
    const url = new URL(raw, base);
    // Dot segments can turn "/..//host" into the path "//host", which reads as another site.
    if (url.origin !== base.origin || url.hash !== "" || url.pathname.startsWith("//")) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

/** The checked same-site path as path + query, for values handed back to the platform. */
function parseRelativePath(raw: string, base: URL): string | null {
  const url = resolveSameSite(raw, base);
  return url ? `${url.pathname}${url.search}` : null;
}

/**
 * `redirectUrl` is passed back to the platform unchanged: our own authorise URL (as the
 * integration guide describes) or a callback path on the platform's identity host.
 */
function parseRedirectUrl(raw: string | undefined, config: AtgSsoConfig): string | null {
  if (!raw || raw.length > MAX_URL_LENGTH) return null;
  const absolute = parseHttpsUrl(raw);
  if (absolute) return isOurAuthoriseUrl(absolute, config) ? absolute.href : null;
  return parseRelativePath(raw, config.identityUrl);
}

function onHost(url: URL | null, hosts: ReadonlySet<string>): URL | null {
  return url !== null && url.port === "" && hosts.has(url.hostname.toLowerCase()) ? url : null;
}

/** The parsed URL when `raw` is https on an allow-listed white-label host, else null. */
export function parseAllowedReturnUrl(raw: string | undefined, config: AtgSsoConfig): URL | null {
  return onHost(parseHttpsUrl(raw), config.returnHosts);
}

/** The white-label site a same-site path is read against: the first allow-listed host, over https. */
function whiteLabelBase(config: AtgSsoConfig): URL | null {
  const [host] = config.returnHosts;
  return host ? new URL(`https://${host}/`) : null;
}

/**
 * `returnUrl` is passed back to the platform unchanged: an https URL on an allow-listed
 * white-label host, or a path on that site (as the live white-label site sends it).
 */
function parseReturnUrl(raw: string | undefined, config: AtgSsoConfig): string | null {
  if (!raw || raw.length > MAX_URL_LENGTH) return null;
  const absolute = parseHttpsUrl(raw);
  if (absolute) return onHost(absolute, config.returnHosts)?.href ?? null;
  const base = whiteLabelBase(config);
  return base ? parseRelativePath(raw, base) : null;
}

/**
 * Sign-out may go back to the white-label site or to the platform's identity host. A same-site
 * path (as the live white-label site sends it) is resolved to an absolute URL on the white-label
 * host, because the browser is redirected to the result.
 */
export function parseAllowedLogoutUrl(raw: string | undefined, config: AtgSsoConfig): URL | null {
  if (raw?.startsWith("/")) {
    const base = whiteLabelBase(config);
    return base && raw.length <= MAX_URL_LENGTH ? resolveSameSite(raw, base) : null;
  }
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

  const redirectUrl = parseRedirectUrl(query.redirectUrl, config);
  if (!redirectUrl) return { ok: false, reason: "redirect_url" };

  const returnUrl = parseReturnUrl(query.returnUrl, config);
  if (!returnUrl) return { ok: false, reason: "return_url" };

  // Only the values that were checked go on: parsing drops tabs and newlines and reads `\` as
  // `/`, so the raw strings can differ from what passed the checks.
  return { ok: true, params: { tenantId, redirectUrl, returnUrl } };
}

/** Query string carrying the authorise values unchanged (for the web page and back). */
export function authoriseQuery(params: AuthoriseParams): string {
  return new URLSearchParams({
    tenantId: params.tenantId,
    redirectUrl: params.redirectUrl,
    returnUrl: params.returnUrl,
  }).toString();
}
