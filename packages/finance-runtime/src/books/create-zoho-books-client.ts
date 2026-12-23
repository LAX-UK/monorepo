import {
  type CallBudget,
  ZohoBooksClient,
  type ZohoBooksConfig,
  type ZohoLogger,
  type ZohoMetrics,
  type ZohoTokenStore,
  type ZohoTransport,
} from "@auction/accounting-zoho-books";
import type { Redis } from "ioredis";
import { redisZohoBooksLimits } from "./redis-zoho-books-limits.js";

export interface ZohoBooksHttpClientDeps {
  /** Shared by every replica: the daily budget, rate window and refresh lock live here. */
  readonly redis: Redis;
  readonly config: ZohoBooksConfig;
  readonly transport: ZohoTransport;
  readonly tokenStore: ZohoTokenStore;
  readonly logger?: ZohoLogger;
  readonly metrics?: ZohoMetrics;
}

/**
 * The one way a runtime builds the Zoho Books HTTP client: always with the limits shared through
 * Redis (`redisZohoBooksLimits`), so N replicas never get N times Zoho's rate limit or budget, or
 * refresh one token at once.
 */
export function createZohoBooksHttpClient(deps: ZohoBooksHttpClientDeps): ZohoBooksClient {
  return createZohoBooksHttpApi(deps).client;
}

/**
 * The client with the daily call budget it counts against, which the adapter's status check draws
 * its share from: both must be the same budget, so they are made together.
 */
export function createZohoBooksHttpApi(deps: ZohoBooksHttpClientDeps): {
  readonly client: ZohoBooksClient;
  readonly budget: CallBudget;
} {
  const { redis, ...rest } = deps;
  const limits = redisZohoBooksLimits(redis, deps.config);
  return { client: new ZohoBooksClient({ ...rest, ...limits }), budget: limits.budget };
}
