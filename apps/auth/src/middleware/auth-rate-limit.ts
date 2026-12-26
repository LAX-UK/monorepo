import { createHash, randomUUID } from "node:crypto";
import {
  AUTH_RATE_LIMIT_POLICY,
  computeSlidingWindowRetryAfterSec,
  slidingWindowRetryAfterSec,
} from "@auction/auth";
import { betterAuthCookieSource } from "@auction/identity-contracts/cookie-names";
import type { Context, Next } from "hono";
import { createMiddleware } from "hono/factory";
import type { ClientIpResolver } from "../infrastructure/client-ip.js";
import { normaliseRequestPath } from "../lib/normalise-request-path.js";
import type { SlidingWindowStore } from "./resilient-sliding-window-store.js";
import {
  type ServerClientAuthenticator,
  authenticateServerCall,
  isAccountServerPath,
  isServerCall,
  presentServerCall,
} from "./server-client-caller.js";

/** Sliding-window thresholds mirroring apps/api to protect the auth issuer from distributed attacks. */
const RL = AUTH_RATE_LIMIT_POLICY;

function rateLimited(c: Context, retryAfterSec: number) {
  c.header("Retry-After", String(retryAfterSec));
  return c.json({ error: "Too many requests", code: "rate_limited", retryAfterSec }, 429);
}

type SlidingWindowAttempt = {
  count: number;
  key: string;
  member: string;
};

async function slidingIncrementTracked(
  redis: SlidingWindowStore,
  key: string,
  windowSec: number,
): Promise<SlidingWindowAttempt> {
  const now = Date.now();
  const minScore = now - windowSec * 1000;
  const member = `${now}:${randomUUID()}`;
  const pipeline = redis.multi();
  pipeline.zadd(key, now, member);
  pipeline.zremrangebyscore(key, 0, minScore);
  pipeline.expire(key, windowSec);
  pipeline.zcard(key);
  const results = await pipeline.exec();
  const card = results?.[3]?.[1];
  return {
    count: typeof card === "number" ? card : Number(card ?? 0),
    key,
    member,
  };
}

async function slidingIncrement(
  redis: SlidingWindowStore,
  key: string,
  windowSec: number,
): Promise<number> {
  return (await slidingIncrementTracked(redis, key, windowSec)).count;
}

async function enforceSlidingLimit(
  c: Context,
  redis: SlidingWindowStore,
  key: string,
  windowSec: number,
  max: number,
): Promise<Response | null> {
  const count = await slidingIncrement(redis, key, windowSec);
  if (count <= max) return null;
  const retryAfterSec = await slidingWindowRetryAfterSec(redis, key, windowSec, count, max);
  return rateLimited(c, retryAfterSec);
}

/** Endpoints where a user submits a TOTP, backup or SMS code, at enrolment, sign-in or step-up. */
const TWO_FACTOR_CODE_PATH = /\/two-factor\/(?:verify-totp|verify-backup-code|verify-otp)$/;

/** Endpoints that change two-factor protection or reveal its enrolment secret. */
const TWO_FACTOR_MANAGE_PATH =
  /\/two-factor\/(?:enable|disable|get-totp-uri|generate-backup-codes)$/;

/** Better Auth answers a wrong or expired code with 400 or 401. */
function isRejectedCode(status: number): boolean {
  return status === 400 || status === 401;
}

/** A short digest of a value the caller chose, so a key never holds it and stays a fixed length. */
function digestOf(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

/**
 * The sign-in gate refuses a request that carries no valid Turnstile check before any email is
 * sent or any password is tried. The refusal names which check is missing, so the page can ask
 * for it and send the same request again.
 */
async function captchaRefusalCode(
  res: Response,
): Promise<"captcha_required" | "captcha_invalid" | null> {
  if (res.status !== 400 && res.status !== 403) return null;
  try {
    const body = (await res.clone().json()) as { code?: unknown };
    return body.code === "captcha_required" || body.code === "captcha_invalid" ? body.code : null;
  } catch {
    return null;
  }
}

async function refund(redis: SlidingWindowStore, attempts: SlidingWindowAttempt[]): Promise<void> {
  await Promise.all(attempts.map((attempt) => redis.zrem(attempt.key, attempt.member)));
}

type FailureBucket = { key: string; windowSec: number; max: number };

/**
 * Identifies whose code is being guessed without storing anything reversible:
 * the signed-in subject during enrolment or step-up, otherwise the sign-in
 * challenge cookie. A fresh password sign-in issues a new challenge cookie, so
 * this bucket alone does not stop an attacker who holds the password; Better
 * Auth's per-factor lockout does, and the per-IP ceiling caps the rest.
 */
async function twoFactorAccountKey(
  headers: Headers,
  resolveSubjectId: ((headers: Headers) => Promise<string | null>) | undefined,
): Promise<string | null> {
  let subjectId: string | null = null;
  try {
    subjectId = resolveSubjectId ? await resolveSubjectId(headers) : null;
  } catch {
    subjectId = null;
  }
  if (subjectId) return createHash("sha256").update(`subject:${subjectId}`).digest("hex");
  // Only this environment's cookie: a foreign prefix (live's, on a shared domain) never counts.
  const challenge = new RegExp(`(?:^|;\\s*)${betterAuthCookieSource("two_factor")}=([^;]+)`).exec(
    headers.get("cookie") ?? "",
  )?.[1];
  return challenge ? createHash("sha256").update(`challenge:${challenge}`).digest("hex") : null;
}

/** Counts failures only, so correct codes and enrolment never consume the budget. */
async function failureBucketRetryAfterSec(
  redis: SlidingWindowStore,
  bucket: FailureBucket,
): Promise<number | null> {
  const now = Date.now();
  const pipeline = redis.multi();
  pipeline.zremrangebyscore(bucket.key, 0, now - bucket.windowSec * 1000);
  pipeline.zcard(bucket.key);
  const results = await pipeline.exec();
  const card = results?.[1]?.[1];
  const count = typeof card === "number" ? card : Number(card ?? 0);
  if (count < bucket.max) return null;
  const oldest = (await redis.zrange(bucket.key, 0, 0, "WITHSCORES"))[1];
  const oldestMs = Number(oldest);
  return Number.isFinite(oldestMs)
    ? computeSlidingWindowRetryAfterSec({
        oldestBlockingScoreMs: oldestMs,
        windowSec: bucket.windowSec,
        nowMs: now,
      })
    : bucket.windowSec;
}

async function recordFailure(redis: SlidingWindowStore, bucket: FailureBucket): Promise<void> {
  await slidingIncrement(redis, bucket.key, bucket.windowSec);
}

/** Per address, plus per account when the caller is known; correct answers are never counted. */
function twoFactorCodeBuckets(ip: string, accountId: string | null): FailureBucket[] {
  const buckets: FailureBucket[] = [
    {
      key: `rl:auth-issuer:2fa-fail:ip:${ip}`,
      windowSec: RL.twoFactorIpWindowSec,
      max: RL.twoFactorIpMax,
    },
  ];
  if (accountId) {
    buckets.push({
      key: `rl:auth-issuer:2fa-fail:account:${accountId}`,
      windowSec: RL.twoFactorAccountWindowSec,
      max: RL.twoFactorAccountMax,
    });
  }
  return buckets;
}

/** The same two-bucket shape for changing two-factor protection, on its own keys and ceilings. */
function twoFactorManageBuckets(ip: string, accountId: string | null): FailureBucket[] {
  const buckets: FailureBucket[] = [
    {
      key: `rl:auth-issuer:2fa-manage-fail:ip:${ip}`,
      windowSec: RL.twoFactorManageWindowSec,
      max: RL.twoFactorManageIpMax,
    },
  ];
  if (accountId) {
    buckets.push({
      key: `rl:auth-issuer:2fa-manage-fail:account:${accountId}`,
      windowSec: RL.twoFactorManageWindowSec,
      max: RL.twoFactorManageMax,
    });
  }
  return buckets;
}

/** Refuses while any bucket is full, runs the request, then records a rejected answer in all. */
async function withFailureBuckets(
  c: Context,
  redis: SlidingWindowStore,
  buckets: FailureBucket[],
  next: Next,
): Promise<Response | undefined> {
  for (const bucket of buckets) {
    const retryAfterSec = await failureBucketRetryAfterSec(redis, bucket);
    if (retryAfterSec !== null) return rateLimited(c, retryAfterSec);
  }
  await next();
  if (isRejectedCode(c.res.status)) {
    await Promise.all(buckets.map((bucket) => recordFailure(redis, bucket)));
  }
  return undefined;
}

async function emailFromJsonBody(req: Request): Promise<string | null> {
  try {
    const body = (await req.clone().json()) as { email?: unknown };
    if (typeof body.email !== "string") return null;
    const normalized = body.email.trim().toLowerCase();
    return normalized.length > 0 && normalized.length <= 254 ? normalized : null;
  } catch {
    return null;
  }
}

/** Match the API host's strict resend-verification IP and email buckets. */
export function createSendVerificationIssuerRateLimitMiddleware(
  redis: SlidingWindowStore,
  clientIp: ClientIpResolver,
) {
  return createMiddleware(async (c, next) => {
    if (c.req.method !== "POST" || !c.req.path.endsWith("/send-verification-email")) {
      await next();
      return;
    }
    const ip = clientIp(c);
    const ipCount = await slidingIncrement(
      redis,
      `rl:auth-issuer:send-verification-ip:${ip}`,
      RL.sendVerificationIpWindowSec,
    );
    if (ipCount > RL.sendVerificationIpMax) {
      return rateLimited(c, RL.sendVerificationIpWindowSec);
    }
    const email = await emailFromJsonBody(c.req.raw);
    if (email) {
      const emailCount = await slidingIncrement(
        redis,
        `rl:auth-issuer:send-verification-email:${email}`,
        RL.sendVerificationEmailWindowSec,
      );
      if (emailCount > RL.sendVerificationEmailMax) {
        return rateLimited(c, RL.sendVerificationEmailWindowSec);
      }
    }
    await next();
  });
}

/**
 * IP-based sliding-window rate limiter for the auth issuer (`/api/auth/*`).
 *
 * The main API already rate-limits its own `/api/auth/*` proxy but the auth
 * issuer can be reached directly (e.g. from mobile clients or misconfigured
 * infra).  Without its own rate limit it is vulnerable to distributed brute-
 * force that bypasses the API gateway.
 */
export function createMagicLinkIssuerRateLimitMiddleware(
  redis: SlidingWindowStore,
  clientIp: ClientIpResolver,
) {
  return createMiddleware(async (c, next) => {
    if (c.req.method !== "POST" || !c.req.path.endsWith("/sign-in/magic-link")) {
      await next();
      return;
    }

    const ip = clientIp(c);
    const ipKey = `rl:auth-issuer:magic-link-ip:${ip}`;
    const ipAttempt = await slidingIncrementTracked(redis, ipKey, RL.magicLinkIpWindowSec);
    if (ipAttempt.count > RL.magicLinkIpMax) {
      const retryAfterSec = await slidingWindowRetryAfterSec(
        redis,
        ipKey,
        RL.magicLinkIpWindowSec,
        ipAttempt.count,
        RL.magicLinkIpMax,
      );
      return rateLimited(c, retryAfterSec);
    }

    let body: { email?: unknown } = {};
    try {
      body = (await c.req.raw.clone().json()) as { email?: unknown };
    } catch {
      await next();
      return;
    }
    const emailAttempts: SlidingWindowAttempt[] = [];
    if (typeof body.email === "string") {
      const normalised = body.email.trim().toLowerCase();
      if (normalised.length > 0 && normalised.length <= 254) {
        const emailKey = `rl:auth-issuer:magic-link-email:${normalised}`;
        const emailAttempt = await slidingIncrementTracked(
          redis,
          emailKey,
          RL.magicLinkEmailWindowSec,
        );
        emailAttempts.push(emailAttempt);
        if (emailAttempt.count > RL.magicLinkEmailMax) {
          const retryAfterSec = await slidingWindowRetryAfterSec(
            redis,
            emailKey,
            RL.magicLinkEmailWindowSec,
            emailAttempt.count,
            RL.magicLinkEmailMax,
          );
          return rateLimited(c, retryAfterSec);
        }
      }
    }
    await next();
    // A request the gate refused for a missing check sent no email, so it is not charged. One
    // refused for an invalid check is still charged to the address, which bounds the
    // verification calls, but not to the mailbox, which received nothing.
    const refusal = await captchaRefusalCode(c.res);
    if (refusal === "captcha_required") await refund(redis, [ipAttempt, ...emailAttempts]);
    else if (refusal === "captcha_invalid") await refund(redis, emailAttempts);
  });
}

export function createAuthIssuerRateLimitMiddleware(
  redis: SlidingWindowStore,
  clientIp: ClientIpResolver,
  options?: {
    resolveSubjectId?: (headers: Headers) => Promise<string | null>;
    /**
     * Proves a confidential client's secret. With it, server-to-server calls that authenticate
     * are budgeted per client and grant instead of per address, because every visitor reaches
     * the issuer through the same few web servers. Without it, every call is counted per address.
     */
    authenticateServerClient?: ServerClientAuthenticator;
  },
) {
  return createMiddleware(async (c, next) => {
    const ip = clientIp(c);
    const path = c.req.path;
    const comparablePath = normaliseRequestPath(path);
    const isPost = c.req.method === "POST";
    const isTwoFactorCodeAttempt = isPost && TWO_FACTOR_CODE_PATH.test(comparablePath);
    const isTwoFactorManage = isPost && TWO_FACTOR_MANAGE_PATH.test(comparablePath);
    const isSignIn = path.includes("/sign-in");
    const isSessionRead = c.req.method === "GET" && path.endsWith("/get-session");
    const isAccountRoute = isPost && isAccountServerPath(path);

    if (isTwoFactorCodeAttempt || isTwoFactorManage) {
      if (isTwoFactorManage) {
        // Every call, right or wrong, also counts against the general per-address limit.
        const limitedByIp = await enforceSlidingLimit(
          c,
          redis,
          `rl:auth-issuer:${ip}`,
          RL.authGeneralWindowSec,
          RL.authGeneralMax,
        );
        if (limitedByIp) return limitedByIp;
      }
      const accountId = await twoFactorAccountKey(c.req.raw.headers, options?.resolveSubjectId);
      return withFailureBuckets(
        c,
        redis,
        isTwoFactorCodeAttempt
          ? twoFactorCodeBuckets(ip, accountId)
          : twoFactorManageBuckets(ip, accountId),
        next,
      );
    }

    if (isPost && path.includes("/sign-up/")) {
      const limitedByIp = await enforceSlidingLimit(
        c,
        redis,
        `rl:auth-issuer:register-ip:${ip}`,
        RL.registerIpWindowSec,
        RL.registerIpMax,
      );
      if (limitedByIp) return limitedByIp;
      const email = await emailFromJsonBody(c.req.raw);
      if (email) {
        const limitedByEmail = await enforceSlidingLimit(
          c,
          redis,
          `rl:auth-issuer:register-email:${email}`,
          RL.registerEmailWindowSec,
          RL.registerEmailMax,
        );
        if (limitedByEmail) return limitedByEmail;
      }
      await next();
      return;
    }

    if (isPost && (path.endsWith("/request-password-reset") || path.includes("/forget-password"))) {
      const limitedByIp = await enforceSlidingLimit(
        c,
        redis,
        `rl:auth-issuer:forgot-ip:${ip}`,
        RL.forgotIpWindowSec,
        RL.forgotIpMax,
      );
      if (limitedByIp) return limitedByIp;
      const email = await emailFromJsonBody(c.req.raw);
      if (email) {
        const limitedByEmail = await enforceSlidingLimit(
          c,
          redis,
          `rl:auth-issuer:forgot-email:${email}`,
          RL.forgotEmailWindowSec,
          RL.forgotEmailMax,
        );
        if (limitedByEmail) return limitedByEmail;
      }
      await next();
      return;
    }

    if (isPost && path.endsWith("/change-password")) {
      const limited = await enforceSlidingLimit(
        c,
        redis,
        `rl:auth-issuer:change-password:${ip}`,
        RL.setupPasswordWindowSec,
        RL.setupPasswordMax,
      );
      if (limited) return limited;
      await next();
      return;
    }

    if (isPost && path.endsWith("/change-email")) {
      const limited = await enforceSlidingLimit(
        c,
        redis,
        `rl:auth-issuer:change-email:${ip}`,
        RL.confirmEmailChangeWindowSec,
        RL.confirmEmailChangeMax,
      );
      if (limited) return limited;
      await next();
      return;
    }

    if (isSignIn && isPost) {
      const attempts: SlidingWindowAttempt[] = [];
      const emailAttempts: SlidingWindowAttempt[] = [];
      const email = await emailFromJsonBody(c.req.raw);
      if (email) {
        const emailKey = `rl:auth-issuer:signin-email:${email}`;
        const emailAttempt = await slidingIncrementTracked(
          redis,
          emailKey,
          RL.signInEmailWindowSec,
        );
        attempts.push(emailAttempt);
        emailAttempts.push(emailAttempt);
        if (emailAttempt.count > RL.signInEmailMax) {
          const retryAfterSec = await slidingWindowRetryAfterSec(
            redis,
            emailKey,
            RL.signInEmailWindowSec,
            emailAttempt.count,
            RL.signInEmailMax,
          );
          return rateLimited(c, retryAfterSec);
        }
      }

      const ipKey = `rl:auth-issuer:signin:${ip}`;
      const ipAttempt = await slidingIncrementTracked(redis, ipKey, RL.signInWindowSec);
      attempts.push(ipAttempt);
      if (ipAttempt.count > RL.signInMax) {
        const retryAfterSec = await slidingWindowRetryAfterSec(
          redis,
          ipKey,
          RL.signInWindowSec,
          ipAttempt.count,
          RL.signInMax,
        );
        return rateLimited(c, retryAfterSec);
      }

      await next();
      if (c.res.status < 400) {
        await refund(redis, attempts);
        return;
      }
      // A request refused for a missing check was never tried, so it is not charged. One refused
      // for an invalid check stays charged to the address, which bounds the verification calls.
      const refusal = await captchaRefusalCode(c.res);
      if (refusal === "captcha_required") await refund(redis, attempts);
      else if (refusal === "captcha_invalid") await refund(redis, emailAttempts);
      return;
    }

    const addressBucket = isAccountRoute
      ? {
          key: `rl:auth-issuer:account-routes:${ip}`,
          windowSec: RL.accountRouteWindowSec,
          max: RL.accountRouteMax,
        }
      : isSessionRead
        ? {
            key: `rl:auth-issuer:session-read:${ip}`,
            windowSec: RL.sessionReadWindowSec,
            max: RL.sessionReadMax,
          }
        : {
            key: `rl:auth-issuer:${ip}`,
            windowSec: RL.authGeneralWindowSec,
            max: RL.authGeneralMax,
          };

    if (options?.authenticateServerClient && isServerCall(c.req.method, path)) {
      // Client authentication that failed is counted in buckets of its own, so a caller that
      // keeps guessing a secret is refused before the lookup, while unrelated traffic from the
      // same address can never fill them and block calls that do authenticate. The bucket is
      // per client the call says it is: several servers can reach the issuer from one address,
      // and one of them sending a wrong secret (a rotation, a bad deploy) must not refuse the
      // others. The address-wide bucket is wider, so many made-up client ids still run out.
      const presented = await presentServerCall(c);
      const authFailureBuckets: FailureBucket[] = presented
        ? [
            {
              key: `rl:auth-issuer:server-auth-fail:${ip}:${digestOf(presented.clientId)}`,
              windowSec: addressBucket.windowSec,
              max: addressBucket.max,
            },
            {
              key: `rl:auth-issuer:server-auth-fail:${ip}`,
              windowSec: addressBucket.windowSec,
              max: addressBucket.max * RL.serverAuthFailureAddressFactor,
            },
          ]
        : [];
      for (const bucket of authFailureBuckets) {
        const blockedFor = await failureBucketRetryAfterSec(redis, bucket);
        if (blockedFor !== null) return rateLimited(c, blockedFor);
      }
      const identity = presented
        ? await authenticateServerCall(c, presented, options.authenticateServerClient)
        : null;
      if (identity?.kind === "authenticated") {
        const { caller } = identity;
        if (caller.grantKey) {
          const limitedByGrant = await enforceSlidingLimit(
            c,
            redis,
            `rl:auth-issuer:server-grant:${caller.clientId}:${caller.grantKey}`,
            RL.serverClientWindowSec,
            RL.serverClientGrantMax,
          );
          if (limitedByGrant) return limitedByGrant;
        }
        // The per-client ceiling bounds a runaway or compromised server, and counts only calls
        // that succeed. Rejected grants (made-up codes, expired tokens) are bounded per visitor
        // where the visitor is known, so one abusive visitor cannot use up the budget that every
        // other person signing in or refreshing through the same server shares.
        const clientKey = `rl:auth-issuer:server-client:${caller.clientId}`;
        const attempt = await slidingIncrementTracked(redis, clientKey, RL.serverClientWindowSec);
        if (attempt.count > RL.serverClientMax) {
          await redis.zrem(attempt.key, attempt.member);
          const retryAfterSec = await slidingWindowRetryAfterSec(
            redis,
            clientKey,
            RL.serverClientWindowSec,
            attempt.count,
            RL.serverClientMax,
          );
          return rateLimited(c, retryAfterSec);
        }
        await next();
        if (c.res.status >= 400) await redis.zrem(attempt.key, attempt.member);
        return;
      }
      if (identity?.kind === "rejected") {
        await Promise.all(authFailureBuckets.map((bucket) => recordFailure(redis, bucket)));
      }
    }

    const { key, windowSec, max } = addressBucket;
    const n = await slidingIncrement(redis, key, windowSec);
    if (n > max) {
      const retryAfterSec = await slidingWindowRetryAfterSec(redis, key, windowSec, n, max);
      return rateLimited(c, retryAfterSec);
    }
    await next();
  });
}

/** Protect the public edge from brute-force attempts against machine credentials. */
export function createMachineTokenRateLimitMiddleware(
  redis: SlidingWindowStore,
  clientIp: ClientIpResolver,
) {
  return createMiddleware(async (c, next) => {
    const ip = clientIp(c);
    const windowSec = 60;
    const max = 10;
    const key = `rl:auth-issuer:machine-token:${ip}`;
    const count = await slidingIncrement(redis, key, windowSec);
    if (count > max) {
      return rateLimited(c, windowSec);
    }
    await next();
  });
}

/** The challenge calls, which hand out a fresh challenge each time. */
const PASSKEY_OPTIONS_PATH = /\/passkey\/generate-(?:authenticate|register)-options$/;
/** The calls that submit a device's answer. */
const PASSKEY_VERIFY_PATH = /\/passkey\/verify-(?:authentication|registration)$/;

/** A passkey's id from the submitted response, hashed so the limiter never stores it. */
async function passkeyCredentialKey(req: Request): Promise<string | null> {
  try {
    const body = (await req.clone().json()) as { response?: { id?: unknown } };
    const id = body.response?.id;
    return typeof id === "string" && id.length > 0 && id.length <= 1_024
      ? createHash("sha256").update(id).digest("hex")
      : null;
  } catch {
    return null;
  }
}

/**
 * Budgets for passkey sign-in and creation, which carry no email or password to budget by:
 * challenges per client address, answers per client address, and answers for one passkey however
 * many addresses they come from. Turnstile is not used: there is nothing to stuff.
 */
export function createPasskeyIssuerRateLimitMiddleware(
  redis: SlidingWindowStore,
  clientIp: ClientIpResolver,
) {
  return createMiddleware(async (c, next) => {
    const path = normaliseRequestPath(c.req.path);
    const asksForChallenge = c.req.method === "GET" && PASSKEY_OPTIONS_PATH.test(path);
    const submitsAnswer = c.req.method === "POST" && PASSKEY_VERIFY_PATH.test(path);
    if (!asksForChallenge && !submitsAnswer) {
      await next();
      return;
    }
    const ip = clientIp(c);
    if (asksForChallenge) {
      const limited = await enforceSlidingLimit(
        c,
        redis,
        `rl:auth-issuer:passkey-options-ip:${ip}`,
        RL.passkeyOptionsWindowSec,
        RL.passkeyOptionsMax,
      );
      if (limited) return limited;
      await next();
      return;
    }
    const byAddress = await enforceSlidingLimit(
      c,
      redis,
      `rl:auth-issuer:passkey-verify-ip:${ip}`,
      RL.passkeyVerifyIpWindowSec,
      RL.passkeyVerifyIpMax,
    );
    if (byAddress) return byAddress;
    const credential = await passkeyCredentialKey(c.req.raw);
    if (credential) {
      const byPasskey = await enforceSlidingLimit(
        c,
        redis,
        `rl:auth-issuer:passkey-verify-credential:${credential}`,
        RL.passkeyVerifyCredentialWindowSec,
        RL.passkeyVerifyCredentialMax,
      );
      if (byPasskey) return byPasskey;
    }
    await next();
  });
}
