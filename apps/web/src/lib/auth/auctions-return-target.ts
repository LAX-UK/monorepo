/** Control characters and backslashes, which URL parsing would silently drop or rewrite. */
function hasUnsafeCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f || char === "\\") return true;
  }
  return false;
}

/**
 * Where "Back to LAX Auctions" goes: the exact page the person came from when the link carried
 * one on LAX Auctions' own site (as a full address or a same-site path), otherwise the site's
 * home. Checked here again, whatever the sign-in service already accepted: this page must never
 * send anyone to another site.
 */
export function resolveAuctionsReturnTarget(raw: string | null | undefined, site: URL): string {
  const value = raw?.trim();
  if (!value || value.length > 2048 || hasUnsafeCharacter(value)) return site.href;
  const isPath = value.startsWith("/") && !value.startsWith("//");
  if (!isPath && !/^https:\/\//i.test(value)) return site.href;
  try {
    const url = new URL(value, site);
    const sameSite =
      url.origin === site.origin && url.protocol === "https:" && !url.username && !url.password;
    return sameSite ? `${url.origin}${url.pathname}${url.search}` : site.href;
  } catch {
    return site.href;
  }
}
