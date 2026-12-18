import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware, getOAuthState } from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";
import type { AuthAfterHook } from "./auth-after-hook.js";
import { appendOidcAuthorizeParams } from "./hosted-auth/flow-context.js";
import { isSafeMagicLinkNextPath } from "./magic-link-callback.js";
import { rotateTrustedDevice } from "./trusted-device.js";

type AuthUser = { id: string; email: string; name: string; twoFactorEnabled?: boolean | null };

/** Mirrors Better Auth's two-factor plugin internals so the pending challenge we
 * create here is consumable by its `/two-factor/verify-totp` / backup-code endpoints. */
const TWO_FACTOR_COOKIE_NAME = "two_factor";
/** Better Auth `twoFactorCookieMaxAge` default. */
const PENDING_CHALLENGE_MAX_AGE_SEC = 600;

/**
 * Paths where a new session must NOT be challenged for app TOTP:
 * - Credential sign-ins: Better Auth's two-factor plugin already gates these natively
 *   (returns `twoFactorRedirect` instead of a session).
 * - `/two-factor/*`: the session created here IS the post-TOTP session.
 * - `/oauth2/*`: the OIDC provider's own endpoints (authorize, token, consent); they create no
 *   sign-in session. A Google or Apple sign-in (`/sign-in/social`, `/callback/*`) is NOT exempt:
 *   a person who turned on two-step verification is asked for the code after the provider too.
 *   Only someone with a password can turn it on, so nobody is left without a way to answer.
 */
const EXEMPT_PATH_PREFIXES = [
  "/sign-in/email",
  "/sign-in/username",
  "/sign-in/phone-number",
  /**
   * A passkey sign-in is both factors in one: the device checked the person and holds the key
   * (SM17), and the session is stamped as two-step. Asking for a code as well would be a second
   * prompt for something already proved.
   */
  "/passkey/verify-authentication",
  "/two-factor",
  "/oauth2",
] as const;

export function isTwoFactorExemptPath(path: string): boolean {
  return EXEMPT_PATH_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** Extracts a safe relative `next` from the verify `callbackURL` (absolute or relative)
 * so the TOTP challenge can preserve the user's original destination. */
export function extractNextFromCallbackUrl(callbackURL: string | null | undefined): string | null {
  if (!callbackURL) return null;
  let next: string | null = null;
  try {
    next = new URL(callbackURL, "https://placeholder.invalid").searchParams.get("next");
  } catch {
    return null;
  }
  return next && isSafeMagicLinkNextPath(next) ? next : null;
}

/** `/two-factor` challenge URL on the Identity issuer, with optional preserved `next`. */
export function buildTwoFactorChallengeUrl(
  authOrigin: string,
  callbackURL?: string | null,
): string {
  const base = `${authOrigin.replace(/\/$/, "")}/two-factor`;
  const next = extractNextFromCallbackUrl(callbackURL);
  const params = new URLSearchParams();
  if (next) params.set("next", next);
  if (callbackURL) params.set("callbackURL", callbackURL);
  // The hosted challenge page resumes the product's sign-in from its own query, so the client
  // hint and any authorize request the callback carries must be repeated there.
  const carried = new URL(base);
  const callbackParams = callbackSearchParams(callbackURL);
  if (callbackParams) appendOidcAuthorizeParams(carried, callbackParams);
  for (const [key, value] of carried.searchParams) params.set(key, value);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

function callbackSearchParams(callbackURL: string | null | undefined): URLSearchParams | null {
  if (!callbackURL) return null;
  try {
    return new URL(callbackURL, "https://placeholder.invalid").searchParams;
  } catch {
    return null;
  }
}

/** Hands a 2FA user off to the TOTP challenge instead of keeping a single-factor session:
 * revokes the fresh session, creates the same pending-2FA state Better Auth's credential
 * flow uses, and redirects to the challenge page. Honors trusted devices. Shared by every
 * passwordless sign-in surface (magic link, email-verify auto-sign-in, future methods).
 */
export async function enforceTwoFactorOnNewSession(deps: {
  user: AuthUser | null | undefined;
  sessionToken: string | null | undefined;
  challengeUrl: string;
  /** True when a valid trust-device cookie covers this user (challenge skipped). */
  isTrustedDevice: () => Promise<boolean>;
  deleteSession: (token: string) => Promise<void>;
  deleteCookie: () => void;
  /** Creates the verification record + signed `two_factor` cookie consumed by verify-totp. */
  createPendingChallenge: () => Promise<void>;
  /** Must throw (Better Auth redirects are control-flow exceptions). */
  redirect: (url: string) => never;
}): Promise<void> {
  const { user, sessionToken } = deps;
  if (!user || !sessionToken) return;
  if (!user.twoFactorEnabled) return;
  if (await deps.isTrustedDevice()) return;

  let revoked = false;
  for (let attempt = 0; attempt < 2 && !revoked; attempt += 1) {
    try {
      await deps.deleteSession(sessionToken);
      revoked = true;
    } catch (err) {
      console.error("[auth] 2FA enforcement session revoke failed", {
        userId: user.id,
        attempt,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  deps.deleteCookie();
  try {
    await deps.createPendingChallenge();
  } catch (err) {
    // Without the pending cookie the challenge page bounces to /login — degraded but safe.
    console.error("[auth] 2FA pending challenge creation failed", {
      userId: user.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
  deps.redirect(deps.challengeUrl);
}

type AuthHookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/**
 * Same pending-2FA state the two-factor plugin creates on credential sign-in: a `2fa-*`
 * verification record, its `2fa-attempts-*` counter, and the signed `two_factor` cookie.
 * Better Auth's code check consumes the counter first and answers INVALID_TWO_FACTOR_COOKIE
 * ("Your sign-in timed out") when it is missing, so both records are always written.
 */
export async function createPendingTwoFactorChallenge(
  ctx: Pick<AuthHookContext, "context" | "setSignedCookie">,
  userId: string,
) {
  const cookie = ctx.context.createAuthCookie(TWO_FACTOR_COOKIE_NAME, {
    maxAge: PENDING_CHALLENGE_MAX_AGE_SEC,
  });
  const identifier = `2fa-${generateRandomString(20)}`;
  const expiresAt = new Date(Date.now() + PENDING_CHALLENGE_MAX_AGE_SEC * 1000);
  await ctx.context.internalAdapter.createVerificationValue({
    value: userId,
    identifier,
    expiresAt,
  });
  await ctx.context.internalAdapter.createVerificationValue({
    value: "0",
    identifier: `2fa-attempts-${identifier}`,
    expiresAt,
  });
  await ctx.setSignedCookie(cookie.name, identifier, ctx.context.secret, cookie.attributes);
}

/**
 * Where the person was heading. A magic link or email verification carries it in the query; a
 * Google or Apple callback keeps it in the provider round trip's state.
 */
async function callbackUrlOf(ctx: AuthHookContext): Promise<string | null> {
  return resolveCallbackUrl(
    ctx.query as Record<string, unknown> | undefined,
    await getOAuthState().catch(() => null),
  );
}

export function resolveCallbackUrl(
  query: Record<string, unknown> | undefined,
  oauthState: { callbackURL?: unknown } | null | undefined,
): string | null {
  const fromQuery = query?.callbackURL;
  if (typeof fromQuery === "string") return fromQuery;
  return typeof oauthState?.callbackURL === "string" ? oauthState.callbackURL : null;
}

export function buildTwoFactorEnforcementAfterHook(options: {
  authOrigin?: string | undefined;
}): AuthAfterHook {
  const authOrigin = options.authOrigin ?? "https://auth.lax.bid";

  return {
    matcher: (context: { path?: string }) => !isTwoFactorExemptPath(context.path ?? ""),
    handler: createAuthMiddleware(async (ctx) => {
      const data = ctx.context.newSession;
      if (!data) return;
      const user = data.user as AuthUser | undefined;
      const callbackURL = await callbackUrlOf(ctx);
      await enforceTwoFactorOnNewSession({
        user,
        sessionToken: data.session?.token,
        challengeUrl: buildTwoFactorChallengeUrl(authOrigin, callbackURL),
        isTrustedDevice: () => (user ? rotateTrustedDevice(ctx, user.id) : Promise.resolve(false)),
        deleteSession: (token) => ctx.context.internalAdapter.deleteSession(token),
        deleteCookie: () => deleteSessionCookie(ctx, true),
        createPendingChallenge: () =>
          user ? createPendingTwoFactorChallenge(ctx, user.id) : Promise.resolve(),
        redirect: (url) => {
          throw ctx.redirect(url);
        },
      });
    }),
  };
}

/** Cross-cutting guard: any endpoint that creates a session (magic-link verify,
 * email-verification auto-sign-in, future sign-in methods) hands 2FA users off to
 * the TOTP challenge, except the exempt paths above.
 */
export function buildTwoFactorEnforcementPlugin(options: {
  authOrigin?: string | undefined;
}): BetterAuthPlugin {
  return {
    id: "two-factor-enforcement",
    hooks: {
      after: [buildTwoFactorEnforcementAfterHook(options)],
    },
  };
}
