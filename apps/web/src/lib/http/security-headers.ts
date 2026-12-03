import { INLINE_HEAD_SCRIPTS } from "@/lib/csp/inline-head-scripts";

/**
 * The app's security response headers, in two sets that share their transport values:
 * - pages (middleware): the page Content-Security-Policy with the script nonce, no framing;
 * - API responses (the BFF proxy): a locked-down policy for data and documents that may be
 *   framed by the app's own pages only, e.g. the staff source-of-funds PDF preview.
 * Edge and Node safe.
 */

const NOSNIFF = "nosniff";
const REFERRER_POLICY = "strict-origin-when-cross-origin";
const HSTS = "max-age=63072000; includeSubDomains; preload";

/** Headers every response carries, page or API: sniffing, referrer and (production) HSTS. */
function applySharedSecurityHeaders(headers: Headers): void {
  headers.set("x-content-type-options", NOSNIFF);
  headers.set("referrer-policy", REFERRER_POLICY);
  // HSTS is a transport-layer control; it must be sent in production regardless
  // of whether CSP is in report-only or enforcing mode.
  if (process.env.NODE_ENV === "production") {
    headers.set("strict-transport-security", HSTS);
  }
}

/** Generate a cryptographically random nonce string for CSP. */
export function generateCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/** CSP `script-src` tokens for the inline head scripts (theme, viewer zone), one hash each. */
const inlineHeadScriptSrcTokensPromise = (async (): Promise<string> => {
  const tokens = await Promise.all(
    INLINE_HEAD_SCRIPTS.map(async (script) => {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(script));
      return `'sha256-${uint8ArrayToBase64(new Uint8Array(buf))}'`;
    }),
  );
  return tokens.join(" ");
})();

/**
 * Build Content-Security-Policy header value.
 * Set `CSP_ENFORCE=1` to flip from report-only to enforcing.
 */
function buildCsp(nonce: string, inlineHeadScriptSrcTokens: string): string {
  const isDev = process.env.NODE_ENV !== "production";
  // Next.js dev mode (HMR / React Refresh) and Turbopack rely on `eval()`,
  // so we permit `'unsafe-eval'` in development only. Production runs without it.
  // The head scripts run without a nonce (avoids hydration mismatch); allow each via its static hash.
  const scriptSrc = isDev
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval' ${inlineHeadScriptSrcTokens} https://*.facebook.net https://js.stripe.com`
    : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${inlineHeadScriptSrcTokens} https://*.facebook.net https://js.stripe.com`;

  const directives = [
    `default-src 'self'`,
    scriptSrc,
    // Inline styles from Next.js emotion / tailwind; adjust as needed.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: https:`,
    `font-src 'self' data:`,
    // Include configured API/auth origins. In local dev these vars are typically
    // absent so we fall back to localhost ports to avoid CSP violations.
    // DigitalOcean Spaces presigned PUTs go directly to *.digitaloceanspaces.com
    `connect-src 'self' ${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"} ${process.env.NEXT_PUBLIC_AUTH_URL ?? "http://localhost:3001"} ${process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:3002"} https://*.digitaloceanspaces.com https://challenges.cloudflare.com https://www.googletagmanager.com https://gtm.lax.bid https://*.google-analytics.com https://*.analytics.google.com https://*.g.doubleclick.net https://stats.g.doubleclick.net https://*.facebook.com https://*.facebook.net https://*.veriff.com https://*.veriff.me https://*.probity.io https://api.stripe.com https://m.stripe.network https://r.stripe.com`.trim(),
    // Cloudflare Turnstile + YouTube + Veriff + Stripe + audited SoF document preview (API origin).
    `frame-src 'self' ${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"} https://challenges.cloudflare.com https://www.youtube.com https://www.youtube-nocookie.com https://*.veriff.com https://*.veriff.me https://*.hotjar.com https://js.stripe.com https://hooks.stripe.com`,
    `frame-ancestors 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    ...(process.env.NEXT_PUBLIC_CSP_REPORT_URI
      ? [`report-uri ${process.env.NEXT_PUBLIC_CSP_REPORT_URI}`]
      : []),
  ];
  return directives.join("; ");
}

const CSP_REPORT_ONLY = process.env.CSP_ENFORCE !== "1";

/**
 * Set the page security headers on `headers`. Pages pass the nonce they render scripts with;
 * a fresh one is generated when none is given.
 */
export async function applyPageSecurityHeaders(
  headers: Headers,
  nonce: string = generateCspNonce(),
): Promise<void> {
  const csp = buildCsp(nonce, await inlineHeadScriptSrcTokensPromise);
  const headerName = CSP_REPORT_ONLY
    ? "content-security-policy-report-only"
    : "content-security-policy";
  headers.set(headerName, csp);
  headers.set("x-frame-options", "DENY");
  applySharedSecurityHeaders(headers);
}

/**
 * PDFs open in the browser's built-in viewer, which a sandboxed document cannot load and which a
 * `default-src 'none'` policy can blank in some browsers (it also stops plugin content).
 */
function isPdfContentType(contentType: string | null): boolean {
  return contentType?.split(";")[0]?.trim().toLowerCase() === "application/pdf";
}

/** A PDF only limits who may frame it, as the API's own preview response does. */
const PDF_CSP = "frame-ancestors 'self'";
/** Anything else loads nothing, runs nothing and is framed by the app's own pages only. */
const API_CSP = "default-src 'none'; frame-ancestors 'self'; sandbox";

/**
 * Set the API response security headers on `headers`: no scripts, styles or subresources, and
 * framing by the app's own pages only. Set the response's content type first; a PDF only
 * restricts framing so the staff document preview can render it in every browser's viewer.
 */
export function applyApiSecurityHeaders(headers: Headers): void {
  const csp = isPdfContentType(headers.get("content-type")) ? PDF_CSP : API_CSP;
  headers.set("content-security-policy", csp);
  headers.delete("content-security-policy-report-only");
  headers.set("x-frame-options", "SAMEORIGIN");
  applySharedSecurityHeaders(headers);
}
