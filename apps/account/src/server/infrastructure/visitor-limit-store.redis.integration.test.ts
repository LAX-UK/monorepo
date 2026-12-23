import { randomUUID } from "node:crypto";
import {
  IdentityRejectedError,
  VISITOR_SIGN_IN_LIMITS,
  admitVisitorSignInStart,
  createRedisVisitorLimitStore,
  mayExchangeCode,
  recordFailedCodeExchange,
} from "@auction/identity-rp";
import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** The per-visitor sign-in counters against the real Redis CI provides (REDIS_URL); skipped when there is none. */
const redisUrl = process.env.REDIS_URL;

let redis: Redis | undefined;
/** A fresh tenant per run, so counters from an earlier run never collide. */
const run = randomUUID().slice(0, 8);

beforeAll(async () => {
  if (!redisUrl) return;
  redis = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
  await redis.ping();
});

afterAll(() => {
  redis?.disconnect();
});

describe.skipIf(!redisUrl)("per-visitor sign-in limits against a real Redis", () => {
  it("refuses one visitor's sign-in starts past the limit and no other visitor's", async () => {
    const store = createRedisVisitorLimitStore(redis as Redis);
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax; n += 1) {
      expect(await admitVisitorSignInStart(store, `t1-${run}`, "203.0.113.20")).toEqual({
        allowed: true,
      });
    }
    const refused = await admitVisitorSignInStart(store, `t1-${run}`, "203.0.113.20");
    expect(refused.allowed).toBe(false);
    expect(await admitVisitorSignInStart(store, `t1-${run}`, "203.0.113.21")).toEqual({
      allowed: true,
    });
  });

  it("does not count a refused start, and says when the window frees up", async () => {
    const store = createRedisVisitorLimitStore(redis as Redis);
    const key = `rl:t3-${run}:signin-start:203.0.113.40`;
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax + 30; n += 1) {
      await admitVisitorSignInStart(store, `t3-${run}`, "203.0.113.40");
    }
    expect(await (redis as Redis).zcard(key)).toBe(VISITOR_SIGN_IN_LIMITS.startMax);
    const refused = await admitVisitorSignInStart(store, `t3-${run}`, "203.0.113.40");
    expect(refused).toEqual({
      allowed: false,
      retryAfterSec: expect.any(Number),
    });
    if (!refused.allowed) {
      expect(refused.retryAfterSec).toBeGreaterThan(0);
      expect(refused.retryAfterSec).toBeLessThanOrEqual(VISITOR_SIGN_IN_LIMITS.startWindowSec);
    }
  });

  it("keeps silent probes and pressed sign-ins in separate budgets", async () => {
    const store = createRedisVisitorLimitStore(redis as Redis);
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax; n += 1) {
      await admitVisitorSignInStart(store, `t4-${run}`, "203.0.113.50", "silent");
    }
    expect(
      (await admitVisitorSignInStart(store, `t4-${run}`, "203.0.113.50", "silent")).allowed,
    ).toBe(false);
    expect(await admitVisitorSignInStart(store, `t4-${run}`, "203.0.113.50")).toEqual({
      allowed: true,
    });
  });

  it("stops code exchanges only for the visitor whose exchanges failed", async () => {
    const store = createRedisVisitorLimitStore(redis as Redis);
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.failedExchangeMax; n += 1) {
      expect(await mayExchangeCode(store, `t2-${run}`, "203.0.113.30")).toBe(true);
      await recordFailedCodeExchange(
        store,
        `t2-${run}`,
        "203.0.113.30",
        new IdentityRejectedError(400, "invalid_grant", "invalid_grant"),
      );
    }
    expect(await mayExchangeCode(store, `t2-${run}`, "203.0.113.30")).toBe(false);
    expect(await mayExchangeCode(store, `t2-${run}`, "203.0.113.31")).toBe(true);
    expect(await (redis as Redis).ttl(`rl:t2-${run}:signin-failed:203.0.113.30`)).toBeGreaterThan(
      0,
    );
  });
});
