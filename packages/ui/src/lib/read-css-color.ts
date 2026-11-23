/**
 * Reads a colour custom property from the page root as a `#rrggbb` string, for third-party
 * widgets that take a colour value rather than CSS (Stripe Connect's appearance options).
 *
 * The raw custom property is not enough: a token that aliases the LAX system holds an unresolved
 * `light-dark(…)` pair, which such widgets cannot parse. This resolves the colour the browser
 * actually draws in the current scheme. When the property is unset, the browser cannot resolve
 * it, or the result is not an opaque sRGB colour, it returns `fallback`.
 */
export function readCssColor(name: `--${string}`, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const root = document.documentElement;
  if (getComputedStyle(root).getPropertyValue(name).trim() === "") return fallback;
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  probe.hidden = true;
  root.append(probe);
  try {
    return rgbToHex(getComputedStyle(probe).color) ?? fallback;
  } finally {
    probe.remove();
  }
}

/** `rgb(24, 26, 26)` or an opaque `rgba(…, 1)` as `#181a1a`; anything else is `null`. */
export function rgbToHex(value: string): string | null {
  const match =
    /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(
      value.trim(),
    );
  if (!match) return null;
  const alpha = match[4];
  if (alpha !== undefined && alpha !== "1" && alpha !== "100%") return null;
  const channels = [match[1], match[2], match[3]].map(Number);
  if (channels.some((channel) => channel > 255)) return null;
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
