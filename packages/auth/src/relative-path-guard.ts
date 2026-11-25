const PLACEHOLDER_ORIGIN = "https://relative-path.invalid";

/** ASCII control characters (below 0x20, and 0x7f). URL parsers drop tab, CR and LF silently. */
export function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * The checks every relative `next` path shares: no control character raw or after any decode step,
 * no `//` or `\` after any decode step, and a URL parser resolves it to the site's own origin.
 */
export function staysOnOwnOrigin(value: string): boolean {
  if (hasControlCharacter(value)) return false;
  try {
    let decoded = value.split("?")[0] ?? value;
    while (true) {
      const nextDecoded = decodeURIComponent(decoded);
      if (nextDecoded.includes("//") || nextDecoded.includes("\\")) return false;
      if (hasControlCharacter(nextDecoded)) return false;
      if (nextDecoded === decoded) break;
      decoded = nextDecoded;
    }
    return new URL(value, PLACEHOLDER_ORIGIN).origin === PLACEHOLDER_ORIGIN;
  } catch {
    return false;
  }
}
