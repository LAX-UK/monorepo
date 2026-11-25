import { createServerClientIpResolver } from "@auction/http-headers/client-ip";
import {
  type VisitorLimitStore,
  type VisitorStartDecision,
  admitVisitorSignInStart,
  mayExchangeCode,
  recordFailedCodeExchange,
} from "@auction/identity-rp";

const LIMIT_PREFIX = "lax-account";
const resolveVisitorIp = createServerClientIpResolver({
  TRUSTED_PROXY_CIDRS: process.env.TRUSTED_PROXY_CIDRS,
  TRUSTED_CLOUDFLARE_PROXY_CIDRS: process.env.TRUSTED_CLOUDFLARE_PROXY_CIDRS,
});

/**
 * The per-visitor guard in front of Account's sign-in routes. A counter that cannot be reached
 * never blocks a sign-in: the issuer's own budgets still apply.
 */
export function createVisitorSignInGuard(store: VisitorLimitStore) {
  return {
    async admitStart(headers: Pick<Headers, "get">): Promise<VisitorStartDecision> {
      try {
        return await admitVisitorSignInStart(store, LIMIT_PREFIX, resolveVisitorIp(headers));
      } catch {
        return { allowed: true };
      }
    },
    async mayExchange(headers: Pick<Headers, "get">): Promise<boolean> {
      try {
        return await mayExchangeCode(store, LIMIT_PREFIX, resolveVisitorIp(headers));
      } catch {
        return true;
      }
    },
    async recordFailedExchange(headers: Pick<Headers, "get">, cause: unknown): Promise<void> {
      try {
        await recordFailedCodeExchange(store, LIMIT_PREFIX, resolveVisitorIp(headers), cause);
      } catch {
        // The failure still shows in the issuer's own budgets.
      }
    },
  };
}
