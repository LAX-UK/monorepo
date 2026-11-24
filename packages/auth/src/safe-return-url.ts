const PLACEHOLDER_ORIGIN = "https://placeholder.invalid";

/** ASCII control characters (below 0x20, and 0x7f). URL parsers drop tab, CR and LF silently. */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Safe relative return paths for issuer-hosted credential flows: same origin only, with no
 * control character, raw or after any decode step.
 */
export function isSafeHostedReturnPath(path: string | null | undefined): boolean {
  if (path == null || path === "") return false;
  if (hasControlCharacter(path)) return false;
  if (!path.startsWith("/")) return false;
  if (path.startsWith("//")) return false;
  if (path.includes("\\")) return false;
  const pathOnly = path.split("?")[0] ?? path;
  if (!pathOnly.startsWith("/")) return false;
  if (pathOnly.startsWith("/api")) return false;
  const blockedPrefixes = [
    "/login",
    "/sign-up",
    "/forgot-password",
    "/reset-password",
    "/verify-email",
    "/resend-verification",
    "/two-factor",
    "/two-factor/setup",
    "/auth/",
  ];
  for (const prefix of blockedPrefixes) {
    if (pathOnly === prefix.replace(/\/$/, "") || pathOnly.startsWith(prefix)) return false;
  }
  try {
    let decoded = pathOnly;
    while (true) {
      const nextDecoded = decodeURIComponent(decoded);
      if (nextDecoded.includes("//") || nextDecoded.includes("\\")) return false;
      if (hasControlCharacter(nextDecoded)) return false;
      if (nextDecoded === decoded) break;
      decoded = nextDecoded;
    }
    if (new URL(path, PLACEHOLDER_ORIGIN).origin !== PLACEHOLDER_ORIGIN) return false;
  } catch {
    return false;
  }
  return true;
}

export function resolveHostedReturnUrl(
  callbackURL: string | null | undefined,
  fallbackPath = "/",
): string {
  if (!callbackURL) return fallbackPath;
  try {
    if (hasControlCharacter(callbackURL)) return fallbackPath;
    const parsed = new URL(callbackURL, PLACEHOLDER_ORIGIN);
    if (parsed.origin !== PLACEHOLDER_ORIGIN) return fallbackPath;
    if (!isSafeHostedReturnPath(`${parsed.pathname}${parsed.search}`)) return fallbackPath;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return fallbackPath;
  }
}
