import { type VisitorLimitStore, createRedisVisitorLimitStore } from "@auction/identity-rp";
import Redis from "ioredis";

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
  };
}

export function createRedisBackedVisitorLimitStore(redisUrl: string): VisitorLimitStore {
  const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 3_000,
    lazyConnect: true,
    enableOfflineQueue: true,
  });
  return createRedisVisitorLimitStore(redis);
}
