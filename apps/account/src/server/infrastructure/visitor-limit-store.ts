import {
  type VisitorLimitStore,
  createRedisVisitorLimitStore,
  retryAfterSeconds,
} from "@auction/identity-rp";
import { createRedisClient } from "@auction/observability/redis-client";

/** Keeps the counters in this process; for tests, where there is no Redis. */
export function createMemoryVisitorLimitStore(): VisitorLimitStore {
  const events = new Map<string, number[]>();
  const live = (key: string, windowSec: number): number[] => {
    const cutoff = Date.now() - windowSec * 1000;
    const kept = (events.get(key) ?? []).filter((at) => at > cutoff);
    events.set(key, kept);
    return kept;
  };
  return {
    async record(key, windowSec) {
      const kept = live(key, windowSec);
      kept.push(Date.now());
      return kept.length;
    },
    async count(key, windowSec) {
      return live(key, windowSec).length;
    },
    async admit(key, windowSec, max) {
      const kept = live(key, windowSec);
      if (kept.length >= max) {
        return {
          admitted: false,
          retryAfterSec: retryAfterSeconds(kept[0] ?? Date.now(), windowSec),
        };
      }
      kept.push(Date.now());
      return { admitted: true };
    },
  };
}

export function createRedisBackedVisitorLimitStore(redisUrl: string): VisitorLimitStore {
  const redis = createRedisClient(redisUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 3_000,
    lazyConnect: true,
    enableOfflineQueue: true,
  });
  return createRedisVisitorLimitStore(redis);
}
