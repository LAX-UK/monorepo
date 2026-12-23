/**
 * Drops the API's own short cache of the public sale and lot lists. The API keeps each list in
 * Redis for 20s under `catalogue:<route>:<query>` (apps/api/src/services/cached-catalogue-list
 * .service.ts). A state move writes the database directly, so without this the web app's purge
 * re-reads the old list from that cache and keeps it for its own 60s window.
 */
import Redis from "ioredis";

export const API_CATALOGUE_KEY_PATTERN = "catalogue:*";

/** `redis` is an ioredis client (or anything with scan and del); returns how many keys went. */
export async function dropApiCatalogueCache(redis) {
  let cursor = "0";
  let dropped = 0;
  do {
    const [next, keys] = await redis.scan(cursor, "MATCH", API_CATALOGUE_KEY_PATTERN, "COUNT", 500);
    if (keys.length > 0) dropped += await redis.del(...keys);
    cursor = next;
  } while (cursor !== "0");
  return dropped;
}

export async function dropApiCatalogueCacheAt(redisUrl) {
  if (!redisUrl) throw new Error("REDIS_URL is not set; the API's list cache cannot be dropped");
  const redis = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    return await dropApiCatalogueCache(redis);
  } finally {
    redis.disconnect();
  }
}
