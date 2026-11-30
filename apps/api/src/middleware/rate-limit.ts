import { createHash } from "node:crypto";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { IRateLimitStore } from "../services/interfaces/rate-limit-store.js";
import { clientIpOf } from "./client-ip.js";

const WINDOW_SEC = 60;
const MAX_REQUESTS = 120;

/**
 * Reads every signed-in page makes. They must never be what turns ordinary browsing into a 429.
 * They reach the API from the web server, which names its visitor with the shared client-ip token
 * (see client-ip.ts); several people behind one address would still share a per-IP bucket.
 * - `skip`: not counted at all (the session read: a burst there would look like a logout).
 * - a number: counted per session (the bearer token), with that budget per window.
 */
const SESSION_READS: Readonly<Record<string, "skip" | number>> = {
  "/users/me": "skip",
  "/legal-entities/me": 600,
};

/**
 * Bid and auto-bid writes. Bidders can share one address (a saleroom's Wi-Fi at a hybrid sale, a
 * mobile carrier's NAT), so a signed-in caller is counted per session. The address is still
 * counted, with a larger budget, so a flood of made-up tokens from one place is not free.
 */
const AUTO_BID_PATH = /^\/lots\/[^/]+\/auto-bid$/;

function isBidWrite(method: string, path: string): boolean {
  if (method === "POST") return path === "/bids";
  return (method === "PUT" || method === "DELETE") && AUTO_BID_PATH.test(path);
}

/** How many signed-in bidders one address may carry before it is treated as a flood. */
const ADDRESS_BUDGET_FACTOR_FOR_BID_WRITES = 10;

/** A short, stable key for the caller's session; never the token itself. */
function sessionKey(authorization: string | undefined): string | null {
  if (!authorization) return null;
  return createHash("sha256").update(authorization).digest("base64url").slice(0, 32);
}

export type RateLimitOptions = {
  /** Requests per client address, per path, per window. Defaults to the general budget. */
  maxRequests?: number;
};

type Bucket = { key: string; max: number };

/** The counters a request is held against, in order; null when it is not counted at all. */
function bucketsFor(c: Context, ip: string, budget: number): readonly [Bucket, ...Bucket[]] | null {
  const { path } = c.req;
  const method = c.req.method;
  const session = sessionKey(c.req.header("authorization"));
  const sessionRead = method === "GET" ? SESSION_READS[path] : undefined;
  if (sessionRead === "skip") return null;
  if (sessionRead !== undefined && session) {
    return [{ key: `rl:session:${session}:${path}`, max: sessionRead }];
  }
  if (session && isBidWrite(method, path)) {
    return [
      { key: `rl:session:${session}:${path}`, max: budget },
      { key: `rl:${ip}:${path}`, max: budget * ADDRESS_BUDGET_FACTOR_FOR_BID_WRITES },
    ];
  }
  return [{ key: `rl:${ip}:${path}`, max: budget }];
}

export function createRateLimitMiddleware(store: IRateLimitStore, options: RateLimitOptions = {}) {
  return createMiddleware(async (c, next) => {
    const buckets = bucketsFor(c, clientIpOf(c), options.maxRequests ?? MAX_REQUESTS);
    if (!buckets) {
      await next();
      return;
    }
    const path = c.req.path;
    let result: Awaited<ReturnType<IRateLimitStore["increment"]>> = { allowed: true, remaining: 0 };
    try {
      for (const bucket of buckets) {
        result = await store.increment(bucket.key, bucket.max, WINDOW_SEC);
        if (!result.allowed) break;
      }
    } catch (err) {
      console.warn("[rate-limit] redis unavailable; allowing request", {
        path,
        err: err instanceof Error ? err.message : String(err),
      });
      await next();
      return;
    }
    if (!result.allowed) {
      if (result.retryAfterSec !== undefined) {
        c.header("Retry-After", String(result.retryAfterSec));
      }
      return c.json({ error: "Too many requests" }, 429);
    }
    await next();
  });
}
