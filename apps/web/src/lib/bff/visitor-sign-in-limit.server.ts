import "server-only";

import { resolveVisitorIp } from "@/lib/http/visitor-ip";
import {
  type SignInStartKind,
  type VisitorLimitStore,
  type VisitorStartDecision,
  admitVisitorSignInStart,
  createRedisVisitorLimitStore,
  mayExchangeCode,
  recordFailedCodeExchange,
} from "@auction/identity-rp";
import { ensureBffRedisConnected } from "./redis.server";

const LIMIT_PREFIX = "bid-bff";

/**
 * Per-visitor budgets for Bid's sign-in routes. The issuer budgets Bid's server as one client, so
 * one visitor's sign-in attempts are held to a limit of their own here, before the issuer is
 * called. A counter that cannot be reached never blocks a sign-in: the issuer's budgets remain.
 */
export function createBidVisitorSignInGuard(
  store: () => Promise<VisitorLimitStore> | VisitorLimitStore,
) {
  return {
    async admitStart(
      headers: Pick<Headers, "get">,
      kind: SignInStartKind = "interactive",
    ): Promise<VisitorStartDecision> {
      try {
        return await admitVisitorSignInStart(
          await store(),
          LIMIT_PREFIX,
          resolveVisitorIp(headers),
          kind,
        );
      } catch {
        return { allowed: true };
      }
    },
    async mayExchange(headers: Pick<Headers, "get">): Promise<boolean> {
      try {
        return await mayExchangeCode(await store(), LIMIT_PREFIX, resolveVisitorIp(headers));
      } catch {
        return true;
      }
    },
    async recordFailedExchange(headers: Pick<Headers, "get">, cause: unknown): Promise<void> {
      try {
        await recordFailedCodeExchange(
          await store(),
          LIMIT_PREFIX,
          resolveVisitorIp(headers),
          cause,
        );
      } catch {
        // The failure still shows in the issuer's budgets.
      }
    },
  };
}

export const bidVisitorSignIn = createBidVisitorSignInGuard(async () =>
  // The shared client connects lazily and queues nothing while offline: connect it first, or the
  // counter's commands are refused and the sign-in never counts.
  createRedisVisitorLimitStore(await ensureBffRedisConnected()),
);
