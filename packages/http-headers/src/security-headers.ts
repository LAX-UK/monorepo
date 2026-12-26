export type SecurityHeader = { key: string; value: string };

/** Same value as lax bid's pages: two years, covering every subdomain, preload-eligible. */
export const HSTS_VALUE = "max-age=63072000; includeSubDomains; preload";

/**
 * The response headers every lax Next app sends, apart from its Content-Security-Policy (each app
 * decides that on its own). The values match lax bid and lax account.
 *
 * - Framing is refused outright: no lax app is embedded in another site's page.
 * - `payment` is left out of Permissions-Policy on purpose: lax shop's express checkout needs
 *   the browser's payment request in the page that hosts Stripe's wallet buttons.
 * - HSTS is skipped in development, where a local server has no TLS to pin.
 */
export function baseSecurityHeaders(options: { development: boolean }): SecurityHeader[] {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), usb=(), interest-cohort=()",
    },
    ...(options.development ? [] : [{ key: "Strict-Transport-Security", value: HSTS_VALUE }]),
  ];
}
