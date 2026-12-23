import { readCssColor } from "../lib/read-css-color.js";

/**
 * A kit colour as a `#rrggbb` literal, for what cannot read a custom property: a canvas, a print
 * window, Stripe. `token` is the name after `--lax-` ("fg", "danger-solid", "line"). The browser
 * resolves it in the page's current scheme; on the server, or when the token is missing or not an
 * opaque colour, `fallback` is returned. Read it when drawing, not at import, so a scheme switch
 * is picked up.
 */
export function readLaxColour(token: string, fallback: string): string {
  return readCssColor(`--lax-${token.replace(/^(?:--)?(?:lax-)?/, "")}`, fallback);
}
