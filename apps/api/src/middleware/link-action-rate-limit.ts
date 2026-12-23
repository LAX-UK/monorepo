import { createHash } from "node:crypto";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { IRateLimitStore } from "../services/interfaces/rate-limit-store.js";
import { clientIpOf } from "./client-ip.js";

const WINDOW_SEC = 60;
/** A person opening or confirming a link, per address. */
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

/** The signed token and the way it arrived, from the query or a JSON body. */
async function linkActionOf(c: Context): Promise<{ token: string | null; oneClick: boolean }> {
  let token = c.req.query("t") ?? null;
  let via = c.req.query("via");
  const isJson = (c.req.header("content-type") ?? "").includes("application/json");
  if (c.req.method === "POST" && isJson && (!token || !via)) {
    const body = (await c.req.raw
      .clone()
      .json()
      .catch(() => ({}))) as { t?: unknown; token?: unknown; via?: unknown };
    if (!token)
      token =
        typeof body.t === "string" ? body.t : typeof body.token === "string" ? body.token : null;
    if (!via && typeof body.via === "string") via = body.via;
  }
  return { token, oneClick: c.req.method === "POST" && via === "one_click" };
}

async function bucketsFor(c: Context): Promise<readonly Bucket[]> {
  const ip = clientIpOf(c);
  const { token, oneClick } = await linkActionOf(c);
  if (oneClick && token) {
    return [
      { key: `rl:link-action:token:${tokenKey(token)}`, max: ONE_CLICK_PER_TOKEN },
      { key: `rl:link-action:one-click:${ip}`, max: ONE_CLICK_PER_ADDRESS },
    ];
  }
  return [{ key: `rl:link-action:${ip}:${c.req.path}`, max: PAGE_PER_ADDRESS }];
}

/**
 * The public, token-only link routes (unsubscribe and alert links). A person's page views and
 * confirmations count per address; a mail app's one-click POSTs count per link, with a high
 * ceiling per address. If the limiter store is unavailable the request is allowed, as for the
 * general limiter.
 */
export function createLinkActionRateLimit(store: IRateLimitStore) {
  return createMiddleware(async (c, next) => {
    let retryAfterSec: number | undefined;
    let blocked = false;
    try {
      for (const bucket of await bucketsFor(c)) {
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
