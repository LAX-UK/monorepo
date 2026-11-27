import type { AtgSsoConfig } from "./config.js";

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

/** True when `raw` is an https URL on one of the allow-listed white-label hosts. */
export function isAllowedReturnUrl(raw: string | undefined, config: AtgSsoConfig): boolean {
  const url = parseHttpsUrl(raw);
  return url !== null && url.port === "" && config.returnHosts.has(url.hostname.toLowerCase());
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

  const redirectUrl = query.redirectUrl;
  const redirect = parseHttpsUrl(redirectUrl);
  if (!redirect || !redirectUrl || !isOurAuthoriseUrl(redirect, config)) {
    return { ok: false, reason: "redirect_url" };
  }

  const returnUrl = query.returnUrl;
  if (!returnUrl || !isAllowedReturnUrl(returnUrl, config)) {
    return { ok: false, reason: "return_url" };
  }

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
