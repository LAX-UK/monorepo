import { normalizeServerClientIpToken } from "@auction/http-headers/client-ip";

/** Shortest shared token the API accepts (`API_SSR_CLIENT_IP_TOKEN` in apps/api/src/env.ts). */
export const MIN_CLIENT_IP_TOKEN_LENGTH = 24;

type Env = Readonly<Record<string, string | undefined>>;

/** Real production; the test stack runs `NODE_ENV=production` with `APP_ENV=test`. */
function isProduction(env: Env): boolean {
  return env.NODE_ENV === "production" && (env.APP_ENV ?? "production") === "production";
}

/**
 * Every Bid API call from this server, the BFF included, names the visitor with this token. Without
 * it the API counts all visitors against this server's own address, so one busy sale would rate-limit
 * every bidder. Production refuses to start rather than run like that.
 */
export function assertClientIpTokenConfigured(env: Env = process.env): void {
  if (!isProduction(env)) return;
  const token = normalizeServerClientIpToken(env.API_SSR_CLIENT_IP_TOKEN) ?? "";
  if (token.length < MIN_CLIENT_IP_TOKEN_LENGTH) {
    throw new Error(
      `API_SSR_CLIENT_IP_TOKEN is required in production (at least ${MIN_CLIENT_IP_TOKEN_LENGTH} characters, the same value as on the API)`,
    );
  }
}
