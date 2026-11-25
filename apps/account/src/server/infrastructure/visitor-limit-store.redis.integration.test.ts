import { randomUUID } from "node:crypto";
import {
  VISITOR_SIGN_IN_LIMITS,
  allowVisitorSignInStart,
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
      expect(await allowVisitorSignInStart(store, `t1-${run}`, "203.0.113.20")).toBe(true);
    }
    expect(await allowVisitorSignInStart(store, `t1-${run}`, "203.0.113.20")).toBe(false);
    expect(await allowVisitorSignInStart(store, `t1-${run}`, "203.0.113.21")).toBe(true);
  });

  it("stops code exchanges only for the visitor whose exchanges failed", async () => {
    const store = createRedisVisitorLimitStore(redis as Redis);
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.failedExchangeMax; n += 1) {
      expect(await mayExchangeCode(store, `t2-${run}`, "203.0.113.30")).toBe(true);
      await recordFailedCodeExchange(store, `t2-${run}`, "203.0.113.30");
    }
    expect(await mayExchangeCode(store, `t2-${run}`, "203.0.113.30")).toBe(false);
    expect(await mayExchangeCode(store, `t2-${run}`, "203.0.113.31")).toBe(true);
    expect(await (redis as Redis).ttl(`rl:t2-${run}:signin-failed:203.0.113.30`)).toBeGreaterThan(
      0,
    );
  });
});
