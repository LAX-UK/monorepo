import { randomUUID } from "node:crypto";
import { IdentityRejectedError } from "./errors.js";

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
  /**
   * Records one event only while the window holds fewer than `max`. A refused event is not kept,
   * so a visitor over budget recovers as the window moves on instead of staying blocked while
   * they keep trying. `retryAfterSec` is when the oldest kept event leaves the window.
   */
  admit(key: string, windowSec: number, max: number): Promise<VisitorAdmission>;
};

export type VisitorAdmission = { admitted: true } | { admitted: false; retryAfterSec: number };

/** What a sign-in start is told: go on, or wait (and for how long). */
export type VisitorStartDecision = { allowed: true } | { allowed: false; retryAfterSec: number };

type RedisPipeline = {
  zadd(key: string, score: number, member: string): RedisPipeline;
  zremrangebyscore(key: string, min: number, max: number): RedisPipeline;
  expire(key: string, seconds: number): RedisPipeline;
  zcard(key: string): RedisPipeline;
  zrem(key: string, member: string): RedisPipeline;
  zrange(key: string, start: number, stop: number, withScores: "WITHSCORES"): RedisPipeline;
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
    async admit(key, windowSec, max) {
      const now = Date.now();
      const member = `${now}:${randomUUID()}`;
      const results = await pipeline()
        .zadd(key, now, member)
        .zremrangebyscore(key, 0, now - windowSec * 1000)
        .expire(key, windowSec)
        .zcard(key)
        .exec();
      if (cardOf(results, 3) <= max) return { admitted: true };
      const [, oldest] = (
        await pipeline().zrem(key, member).zrange(key, 0, 0, "WITHSCORES").exec()
      )?.[1] ?? [null, []];
      const oldestAt = Number((oldest as string[] | undefined)?.[1] ?? now);
      return { admitted: false, retryAfterSec: retryAfterSeconds(oldestAt, windowSec, now) };
    },
  };
}

/** Whole seconds until an event recorded at `at` leaves the window; never less than one. */
export function retryAfterSeconds(at: number, windowSec: number, now = Date.now()): number {
  return Math.max(1, Math.ceil((at + windowSec * 1000 - now) / 1000));
}

/** A visitor whose address could not be resolved shares no budget: the provider's still apply. */
function limited(visitorIp: string): boolean {
  return visitorIp.length > 0 && visitorIp !== "unknown";
}

/**
 * Which sign-in start is counted. A silent probe runs on a visitor's page views, without them
 * pressing anything, so it has a budget of its own: it never spends the one for pressing "Sign in".
 */
export type SignInStartKind = "interactive" | "silent";

/**
 * The part of an address one visitor can vary at will. A household or device is handed a whole
 * IPv6 /64, so counting each full address would give an attacker a fresh budget per address; the
 * /64 is what is counted. An IPv4-mapped IPv6 address counts as the IPv4 address it carries.
 */
export function visitorBudgetAddress(visitorIp: string): string {
  const ip = visitorIp.trim().toLowerCase().split("%")[0] ?? "";
  if (!ip.includes(":")) return ip;
  const mapped = /^(?:0{0,4}:){2,5}(?:ffff:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);
  if (mapped?.[1]) return mapped[1];
  const [head = "", tail, ...extra] = ip.split("::");
  if (extra.length > 0) return ip;
  const headGroups = head === "" ? [] : head.split(":");
  const tailGroups = tail === undefined || tail === "" ? [] : tail.split(":");
  const missing = 8 - headGroups.length - tailGroups.length;
  if (tail === undefined ? headGroups.length !== 8 : missing < 1) return ip;
  const groups = [
    ...headGroups,
    ...Array<string>(tail === undefined ? 0 : missing).fill("0"),
    ...tailGroups,
  ];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return ip;
  return `${groups
    .slice(0, 4)
    .map((group) => group.padStart(4, "0"))
    .join(":")}::/64`;
}

const startKey = (visitorIp: string, prefix: string, kind: SignInStartKind) =>
  `rl:${prefix}:${kind === "silent" ? "signin-probe" : "signin-start"}:${visitorBudgetAddress(visitorIp)}`;
const failedKey = (visitorIp: string, prefix: string) =>
  `rl:${prefix}:signin-failed:${visitorBudgetAddress(visitorIp)}`;

/**
 * Counts a sign-in start for this visitor. Over budget, the start is refused and not counted, with
 * how long to wait. `prefix` names the app so two apps sharing a Redis never share a counter.
 */
export async function admitVisitorSignInStart(
  store: VisitorLimitStore,
  prefix: string,
  visitorIp: string,
  kind: SignInStartKind = "interactive",
): Promise<VisitorStartDecision> {
  if (!limited(visitorIp)) return { allowed: true };
  const admission = await store.admit(
    startKey(visitorIp, prefix, kind),
    VISITOR_SIGN_IN_LIMITS.startWindowSec,
    VISITOR_SIGN_IN_LIMITS.startMax,
  );
  return admission.admitted
    ? { allowed: true }
    : { allowed: false, retryAfterSec: admission.retryAfterSec };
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

/**
 * True only when the visitor's own code or session was refused: `invalid_grant`, or
 * `login_required` (the recent-authentication rejections). A refusal of the server's own client
 * credentials (`invalid_client`, `unauthorized_client`) or any 4xx without an OAuth error code is
 * a server fault and must not be charged to visitors.
 */
function isVisitorOwnRejection(cause: unknown): boolean {
  return (
    cause instanceof IdentityRejectedError &&
    (cause.oauthError === "invalid_grant" || cause.oauthError === "login_required")
  );
}

/**
 * Counts one code exchange that failed, if the failure is the visitor's: the provider refused the
 * code. A provider that is down, slow or overloaded refuses nobody, so those failures are not
 * counted; people retrying through an outage would otherwise use up the budget and stay refused
 * after the provider recovers.
 */
export async function recordFailedCodeExchange(
  store: VisitorLimitStore,
  prefix: string,
  visitorIp: string,
  cause: unknown,
): Promise<void> {
  if (!limited(visitorIp) || !isVisitorOwnRejection(cause)) return;
  await store.record(failedKey(visitorIp, prefix), VISITOR_SIGN_IN_LIMITS.failedExchangeWindowSec);
}
