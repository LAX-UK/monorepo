const PLACEHOLDER_ORIGIN = "https://rp-return.invalid";

/** ASCII control characters (below 0x20, and 0x7f). URL parsers drop tab, CR and LF silently. */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Same-origin relative path for post-auth redirects, or null.
 * Browsers treat `\` as `/`, so `/\evil.example` is protocol-relative.
 */
export function safeRelativeReturnPath(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  if (value.includes("\\")) return null;
  if (hasControlCharacter(value)) return null;
  try {
    // Encoded forms too: a later reader that decodes the path must not find a control character,
    // a second slash or a backslash.
    let decoded = value.split("?")[0] ?? value;
    while (true) {
      const nextDecoded = decodeURIComponent(decoded);
      if (nextDecoded.includes("//") || nextDecoded.includes("\\")) return null;
      if (hasControlCharacter(nextDecoded)) return null;
      if (nextDecoded === decoded) break;
      decoded = nextDecoded;
    }
    if (new URL(value, PLACEHOLDER_ORIGIN).origin !== PLACEHOLDER_ORIGIN) return null;
  } catch {
    return null;
  }
  return value;
}

/** A login hint taken from a query string: a plausible email, or nothing. */
export function safeLoginHint(raw: string | null | undefined): string | null {
  const hint = raw?.trim() ?? "";
  return hint.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hint) ? hint : null;
}
