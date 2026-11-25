import "server-only";

import { resolveVisitorIp } from "@/lib/http/visitor-ip";
import {
  type VisitorLimitStore,
  allowVisitorSignInStart,
  createRedisVisitorLimitStore,
  mayExchangeCode,
  recordFailedCodeExchange,
} from "@auction/identity-rp";
import { getBffRedis } from "./redis.server";

const LIMIT_PREFIX = "bid-bff";

/**
 * Per-visitor budgets for Bid's sign-in routes. The issuer budgets Bid's server as one client, so
 * one visitor's sign-in attempts are held to a limit of their own here, before the issuer is
 * called. A counter that cannot be reached never blocks a sign-in: the issuer's budgets remain.
 */
export function createBidVisitorSignInGuard(store: () => VisitorLimitStore) {
  return {
    async allowStart(headers: Pick<Headers, "get">): Promise<boolean> {
      try {
        return await allowVisitorSignInStart(store(), LIMIT_PREFIX, resolveVisitorIp(headers));
      } catch {
        return true;
      }
    },
    async mayExchange(headers: Pick<Headers, "get">): Promise<boolean> {
      try {
        return await mayExchangeCode(store(), LIMIT_PREFIX, resolveVisitorIp(headers));
      } catch {
        return true;
      }
    },
    async recordFailedExchange(headers: Pick<Headers, "get">): Promise<void> {
      try {
        await recordFailedCodeExchange(store(), LIMIT_PREFIX, resolveVisitorIp(headers));
      } catch {
        // The failure still shows in the issuer's budgets.
      }
    },
  };
}

export const bidVisitorSignIn = createBidVisitorSignInGuard(() =>
  createRedisVisitorLimitStore(getBffRedis()),
);
