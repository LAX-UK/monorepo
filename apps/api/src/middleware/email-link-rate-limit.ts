import { createHash } from "node:crypto";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { IRateLimitStore } from "../services/interfaces/rate-limit-store.js";
import { clientIpOf } from "./client-ip.js";

const WINDOW_SEC = 60;
/** A person opening or confirming an unsubscribe link, per address. */
const PAGE_PER_ADDRESS = 20;
/** A mail app's one-click POSTs for one link: a few retries, never a flood. */
const ONE_CLICK_PER_TOKEN = 10;
/**
 * One-click POSTs arrive from the mail provider's shared egress addresses, many people at once, so
 * the address ceiling is far higher; the per-token bucket is what stops one link being hammered.
 */
const ONE_CLICK_PER_ADDRESS = 600;

function tokenKey(token: string): string {
  return createHash("sha256").update(token).digest("base64url").slice(0, 32);
}

type Bucket = { key: string; max: number };

function bucketsFor(c: Context): readonly Bucket[] {
  const ip = clientIpOf(c);
  const token = c.req.query("t");
  const oneClick = c.req.method === "POST" && c.req.query("via") === "one_click";
  if (oneClick && token) {
    return [
      { key: `rl:email-link:token:${tokenKey(token)}`, max: ONE_CLICK_PER_TOKEN },
      { key: `rl:email-link:one-click:${ip}`, max: ONE_CLICK_PER_ADDRESS },
    ];
  }
  return [{ key: `rl:email-link:${ip}:${c.req.path}`, max: PAGE_PER_ADDRESS }];
}

/**
 * The public, token-only unsubscribe routes. A person's page views and confirmations count per
 * address; a mail app's one-click POSTs count per link, with a high ceiling per address. If the
 * limiter store is unavailable the request is allowed, as for the general limiter.
 */
export function createEmailLinkRateLimit(store: IRateLimitStore) {
  return createMiddleware(async (c, next) => {
    let retryAfterSec: number | undefined;
    let blocked = false;
    try {
      for (const bucket of bucketsFor(c)) {
        const result = await store.increment(bucket.key, bucket.max, WINDOW_SEC);
        if (!result.allowed) {
          blocked = true;
          retryAfterSec = result.retryAfterSec;
          break;
        }
      }
    } catch (err) {
      console.warn("[rate-limit] redis unavailable; allowing request", {
        path: c.req.path,
        err: err instanceof Error ? err.message : String(err),
      });
    }
    if (blocked) {
      if (retryAfterSec !== undefined) c.header("Retry-After", String(retryAfterSec));
      return c.json({ error: "Too many requests" }, 429);
    }
    await next();
  });
}
