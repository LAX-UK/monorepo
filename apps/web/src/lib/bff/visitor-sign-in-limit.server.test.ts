import {
  IdentityRejectedError,
  IdentityUnavailableError,
  VISITOR_SIGN_IN_LIMITS,
  type VisitorLimitStore,
} from "@auction/identity-rp";
import { describe, expect, it, vi } from "vitest";

import { createBidVisitorSignInGuard } from "./visitor-sign-in-limit.server";

vi.mock("server-only", () => ({}));
vi.mock("./redis.server", () => ({ ensureBffRedisConnected: async () => ({ multi: () => ({}) }) }));

function memoryStore(): VisitorLimitStore {
  const counts = new Map<string, number>();
  return {
    async record(key) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return counts.get(key) ?? 0;
    },
    async count(key) {
      return counts.get(key) ?? 0;
    },
    async admit(key, _windowSec, max) {
      const used = counts.get(key) ?? 0;
      if (used >= max) return { admitted: false, retryAfterSec: 30 };
      counts.set(key, used + 1);
      return { admitted: true };
    },
  };
}

const visitor = (ip: string) => ({
  get: (name: string) => (name.toLowerCase() === "x-forwarded-for" ? ip : null),
});

const refused = new IdentityRejectedError(400, "invalid_grant", "invalid_grant");

describe("Bid per-visitor sign-in guard", () => {
  it("refuses one visitor's sign-in starts past the limit and no one else's", async () => {
    const store = memoryStore();
    const shared = createBidVisitorSignInGuard(() => store);
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax; n += 1) {
      expect(await shared.admitStart(visitor("203.0.113.9"))).toEqual({ allowed: true });
    }
    expect(await shared.admitStart(visitor("203.0.113.9"))).toEqual({
      allowed: false,
      retryAfterSec: 30,
    });
    expect(await shared.admitStart(visitor("203.0.113.10"))).toEqual({ allowed: true });
  });

  it("stops code exchanges for a visitor once enough of theirs failed", async () => {
    const store = memoryStore();
    const guard = createBidVisitorSignInGuard(() => store);
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.failedExchangeMax; n += 1) {
      await guard.recordFailedExchange(visitor("203.0.113.9"), refused);
    }
    expect(await guard.mayExchange(visitor("203.0.113.9"))).toBe(false);
    expect(await guard.mayExchange(visitor("203.0.113.10"))).toBe(true);
  });

  it("does not hold an issuer outage against visitors who retry through it", async () => {
    const store = memoryStore();
    const guard = createBidVisitorSignInGuard(() => store);
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.failedExchangeMax + 5; n += 1) {
      await guard.recordFailedExchange(visitor("203.0.113.9"), new IdentityUnavailableError("5xx"));
    }
    expect(await guard.mayExchange(visitor("203.0.113.9"))).toBe(true);
  });

  it("never blocks a sign-in because its counter cannot be reached", async () => {
    const broken: VisitorLimitStore = {
      async record() {
        throw new Error("redis down");
      },
      async count() {
        throw new Error("redis down");
      },
      async admit() {
        throw new Error("redis down");
      },
    };
    const guard = createBidVisitorSignInGuard(() => broken);
    expect(await guard.admitStart(visitor("203.0.113.9"))).toEqual({ allowed: true });
    expect(await guard.mayExchange(visitor("203.0.113.9"))).toBe(true);
    await expect(
      guard.recordFailedExchange(visitor("203.0.113.9"), refused),
    ).resolves.toBeUndefined();
  });
});
