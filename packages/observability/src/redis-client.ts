import { Redis, type RedisOptions } from "ioredis";

/**
 * Network gateways between services and Valkey drop connections that stay idle for a few
 * minutes. TCP keepalive probes shorter than that expiry keep idle connections healthy.
 */
export const REDIS_KEEP_ALIVE_MS = 30_000;

/** Socket options applied to every long-lived Valkey/Redis client. */
export const REDIS_KEEP_ALIVE_OPTIONS = {
  keepAlive: REDIS_KEEP_ALIVE_MS,
  noDelay: true,
} as const satisfies RedisOptions;

/** Keepalive defaults first, so a caller can still override any option explicitly. */
export function withRedisKeepAlive(options: RedisOptions = {}): RedisOptions {
  return { ...REDIS_KEEP_ALIVE_OPTIONS, ...options };
}

/**
 * Create an ioredis client with TCP keepalive enabled. All other options are passed through
 * unchanged, so callers keep their own retry, lazy-connect and ready-check behaviour.
 */
export function createRedisClient(url: string, options?: RedisOptions): Redis;
export function createRedisClient(options: RedisOptions): Redis;
export function createRedisClient(
  urlOrOptions: string | RedisOptions,
  options?: RedisOptions,
): Redis {
  if (typeof urlOrOptions === "string") {
    return new Redis(urlOrOptions, withRedisKeepAlive(options));
  }
  return new Redis(withRedisKeepAlive(urlOrOptions));
}
