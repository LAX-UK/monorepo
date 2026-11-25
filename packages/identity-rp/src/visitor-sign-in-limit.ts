import { randomUUID } from "node:crypto";

/**
 * Per-visitor budgets for a web server's sign-in routes. Every visitor reaches the identity
 * provider through the same few servers, so the provider budgets those calls per client and
 * cannot tell visitors apart. The web server can: it limits how often one visitor starts a
 * sign-in and how many of that visitor's code exchanges fail, before the provider is called.
 */
export const VISITOR_SIGN_IN_LIMITS = {
  /** Starting a sign-in (login route), counted per visitor address. */
  startWindowSec: 600,
  startMax: 120,
  /** Authorization-code exchanges the provider refused, counted per visitor address. */
  failedExchangeWindowSec: 600,
  failedExchangeMax: 20,
} as const;

/** Sliding-window counters keyed by an opaque string. */
export type VisitorLimitStore = {
  /** Records one event and returns how many events the window now holds, this one included. */
  record(key: string, windowSec: number): Promise<number>;
  /** Returns how many events the window holds without recording one. */
  count(key: string, windowSec: number): Promise<number>;
};

type RedisPipeline = {
  zadd(key: string, score: number, member: string): RedisPipeline;
  zremrangebyscore(key: string, min: number, max: number): RedisPipeline;
  expire(key: string, seconds: number): RedisPipeline;
  zcard(key: string): RedisPipeline;
  exec(): Promise<Array<[Error | null, unknown]> | null>;
};

/** The few Redis commands the limiter needs (an `ioredis` client satisfies it). */
export type VisitorLimitRedis = { multi(): unknown };

function cardOf(results: Array<[Error | null, unknown]> | null, index: number): number {
  const card = results?.[index]?.[1];
  return typeof card === "number" ? card : Number(card ?? 0);
}

export function createRedisVisitorLimitStore(redis: VisitorLimitRedis): VisitorLimitStore {
  const pipeline = () => redis.multi() as RedisPipeline;
  return {
    async record(key, windowSec) {
      const now = Date.now();
      const results = await pipeline()
        .zadd(key, now, `${now}:${randomUUID()}`)
        .zremrangebyscore(key, 0, now - windowSec * 1000)
        .expire(key, windowSec)
        .zcard(key)
        .exec();
      return cardOf(results, 3);
    },
    async count(key, windowSec) {
      const now = Date.now();
      const results = await pipeline()
        .zremrangebyscore(key, 0, now - windowSec * 1000)
        .zcard(key)
        .exec();
      return cardOf(results, 1);
    },
  };
}

/** A visitor whose address could not be resolved shares no budget: the provider's still apply. */
function limited(visitorIp: string): boolean {
  return visitorIp.length > 0 && visitorIp !== "unknown";
}

const startKey = (visitorIp: string, prefix: string) => `rl:${prefix}:signin-start:${visitorIp}`;
const failedKey = (visitorIp: string, prefix: string) => `rl:${prefix}:signin-failed:${visitorIp}`;

/**
 * Counts a sign-in start for this visitor. Returns false when the visitor is over budget.
 * `prefix` names the app so two apps sharing a Redis never share a counter.
 */
export async function allowVisitorSignInStart(
  store: VisitorLimitStore,
  prefix: string,
  visitorIp: string,
): Promise<boolean> {
  if (!limited(visitorIp)) return true;
  const used = await store.record(
    startKey(visitorIp, prefix),
    VISITOR_SIGN_IN_LIMITS.startWindowSec,
  );
  return used <= VISITOR_SIGN_IN_LIMITS.startMax;
}

/** True while this visitor may still try a code exchange (read only: nothing is counted). */
export async function mayExchangeCode(
  store: VisitorLimitStore,
  prefix: string,
  visitorIp: string,
): Promise<boolean> {
  if (!limited(visitorIp)) return true;
  const failed = await store.count(
    failedKey(visitorIp, prefix),
    VISITOR_SIGN_IN_LIMITS.failedExchangeWindowSec,
  );
  return failed < VISITOR_SIGN_IN_LIMITS.failedExchangeMax;
}

/** Counts one code exchange the provider refused. */
export async function recordFailedCodeExchange(
  store: VisitorLimitStore,
  prefix: string,
  visitorIp: string,
): Promise<void> {
  if (!limited(visitorIp)) return;
  await store.record(failedKey(visitorIp, prefix), VISITOR_SIGN_IN_LIMITS.failedExchangeWindowSec);
}
