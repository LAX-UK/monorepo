const PLACEHOLDER_ORIGIN = "https://next-path.invalid";

/** ASCII control characters (below 0x20, and 0x7f). URL parsers drop tab, CR and LF silently. */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** Same-origin relative paths only. Blocks open redirects (`//evil`, `https:`, `\`, `/api`, etc.).
 * Rejects URL-encoded variants (e.g. `/%2F%2Fevil.com` → `///evil.com`) and control characters,
 * raw or encoded, and anything a URL parser would resolve to another origin.
 */
export function isSafeNextPath(next: string | null | undefined): boolean {
  if (next == null || next === "") return false;
  if (hasControlCharacter(next)) return false;
  if (!next.startsWith("/")) return false;
  if (next.startsWith("//")) return false;
  if (next.includes("\\")) return false;
  const pathOnly = next.split("?")[0] ?? next;
  if (!pathOnly.startsWith("/")) return false;
  if (pathOnly.startsWith("/api")) return false;
  if (pathOnly.startsWith("/admin/api")) return false;
  const blockedPrefixes = [
    "/login",
    "/register",
    "/account-suspended",
    "/forgot-password",
    "/reset-password",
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
    if (new URL(next, PLACEHOLDER_ORIGIN).origin !== PLACEHOLDER_ORIGIN) return false;
  } catch {
    return false;
  }
  return true;
}
