/**
 * Better Auth session cookie security (verified against `better-auth@1.6.9`,
 * `dist/cookies/index.mjs` → `createCookie`):
 *
 * - **httpOnly:** `true` on all auth cookies (session token, session data cache,
 *   account store, etc.).
 * - **sameSite:** `"lax"` by default; merged with {@link AuthEnv} `cookieDomain`
 *   overrides below.
 * - **secure:** `true` on the cookie *attributes* when Better Auth uses the
 *   `__Secure-` name prefix. That prefix is applied when `advanced.useSecureCookies`
 *   is explicitly set, **or** when `baseURL` uses `https:`, **or** when
 *   `NODE_ENV` is production (`isProduction` from `@better-auth/core/env`).
 *   Local HTTP dev therefore gets non-`__Secure-` names unless you force HTTPS.
 * - **This wrapper:** `advanced.useSecureCookies` is set to `false` only when
 *   `allowInsecureCookies` is true (tests). When `cookieDomain` is set for
 *   cross-subdomain cookies, `defaultCookieAttributes` adds
 *   `{ domain, sameSite: "lax", secure: true }`, aligning session cookies with
 *   HTTPS production deployments.
 *
 * **`__Host-` prefix:** Not used — incompatible with `Domain` for `*.lax.bid`.
 *
 * JWT access tokens (15m) are configured via the `jwt` plugin separately from
 * the DB-backed session cookie TTL (`session.expiresIn` / `updateAge` below).
 */

import { ACCOUNT_ACTION_DONE_PATH } from "@auction/identity-contracts";
import { betterAuthCookiePrefix } from "@auction/identity-contracts/cookie-names";
import { betterAuth } from "better-auth";
import type { AuthHookDeps } from "./auth-hooks/auth-hook-deps.js";
import { buildDatabaseHooks } from "./auth-hooks/database-hooks.js";
import { AUTH_TIMINGS, DEFAULT_JWT_AUDIENCE } from "./auth-timings.js";
import { AUTH_IP_ADDRESS_HEADERS } from "./client-ip-headers.js";
import { type AuthLifecycleCallbacks, DISABLED_AUTH_ENDPOINT_PATHS } from "./contracts.js";
import { type PasskeyConfig, type PasskeyPorts, buildPasskeyPlugin } from "./passkey-plugin.js";
import type { AuthDatabase } from "./phone-number-plugin.js";
import {
  type AccountSetupContext,
  buildAccountSetupLinkSender,
} from "./plugins/account-setup-link.js";
import { buildExistingAccountSignUpNotice } from "./plugins/existing-account-sign-up.js";
import { buildSetupCutoffPlugin, setupCutoffIdentifier } from "./plugins/setup-cutoff.js";
import type { AuthPorts } from "./ports/index.js";
import {
  buildEmailAndPasswordBlock,
  buildEmailVerificationBlock,
  buildJwtAndOidcPlugins,
} from "./server-plugins.js";
import { buildSocialSignInPolicyPlugin } from "./social-sign-in-plugin.js";

export type AuthEnv = {
  /** Better Auth database adapter from `buildDrizzleDatabase` in apps/auth. */
  database: AuthDatabase;
  ports: AuthPorts;
  secret: string;
  /** e.g. http://localhost:3001 */
  baseURL: string;
  /** Stable external OIDC issuer, e.g. https://auth.lax.bid */
  issuerURL?: string | undefined;
  trustedOrigins?: string[] | undefined;
  /** Set to true to allow cookies over HTTP (non-HTTPS). Only for testing! */
  allowInsecureCookies?: boolean;
  webOrigin?: string | undefined;
  googleClientId?: string | undefined;
  googleClientSecret?: string | undefined;
  appleClientId?: string | undefined;
  /** Apple client secret JWT. If absent, Apple is feature-flagged off. */
  appleClientSecret?: string | undefined;
  requireEmailVerification?: boolean | undefined;
  /** First-party JWT `aud` claim consumed by product APIs. */
  jwtAudience?: string | undefined;
  /** TOTP issuer label shown in authenticator apps. */
  totpIssuer?: string | undefined;
  /** URL for the sessions settings page linked from password-reset emails. */
  sessionsSettingsUrl?: string | undefined;
  /**
   * Passkeys, when this environment offers them: the issuer's host and origin, and what the
   * plugin writes back. Absent, no passkey endpoint exists at all.
   */
  passkey?: { config: PasskeyConfig; ports: PasskeyPorts } | undefined;
  /** Called when the facts a Google or Apple sign-in depends on cannot be read; the sign-in fails closed. */
  onSocialPolicyReadFailed?: ((error: unknown) => void) | undefined;
  /** Called after password reset succeeds — revoke all other sessions; returns count of revoked rows (optional; wired in apps/api). */
  revokeAllSessions?: ((userId: string) => Promise<number>) | undefined;
  /** Invoked from `databaseHooks.user.create.after` for every new auth user (email + OAuth).
   * The api wires this to provision the user's personal legal entity (Phase B / SE-P24).
   * Errors are caught + logged and never block account creation.
   */
  onUserCreated?: AuthLifecycleCallbacks["onUserCreated"];
  /** Called after the first account row is created. OAuth signup attribution uses
   * this because Better Auth creates the user before its provider account.
   */
  onAccountCreated?: AuthLifecycleCallbacks["onAccountCreated"];
  /** Invoked from `emailVerification.afterEmailVerification` when the user confirms their email. */
  onEmailVerified?: AuthLifecycleCallbacks["onEmailVerified"];
  /** Invoked from `databaseHooks.user.update.after` when canonical profile fields change. */
  onUserUpdated?:
    | ((authUser: {
        id: string;
        email: string;
        name: string;
        phoneNumber?: string | null;
        phoneNumberVerified?: boolean | null;
        image?: string | null;
      }) => Promise<void>)
    | undefined;
  /**
   * When `true`, `databaseHooks.session.create.after` reports every new session so the issuer
   * can email about sign-ins from a device it has not seen recently. Enabled in production;
   * leave unset in tests.
   */
  enableNewDeviceLoginEmail?: boolean | undefined;
  /** See `AuthHookDeps.sessionExpiry`. */
  sessionExpiry?: AuthHookDeps["sessionExpiry"];
  /** Hash of the private device marker a request carries, or null (see AuthHookDeps). */
  readDeviceHash?: ((headers: Headers | undefined) => string | null) | undefined;
  /** Forgets a browser's marker when it signs itself out (see AuthHookDeps). */
  forgetDeviceMarker?:
    | ((input: { userId: string; deviceHash: string }) => Promise<void>)
    | undefined;
  /** When true, `databaseHooks.user.create.before` rejects all new auth users. */
  blockNewUserRegistration?: boolean | undefined;
  breachedPasswordChecker?: import("./ports/breached-password-checker.js").BreachedPasswordChecker;
  /** Request-scoped claims resolver used by the OIDC authorization-code flow. */
  resolveOidcIdTokenClaims?:
    | ((input: {
        subjectId: string;
        clientId: string;
      }) => Promise<{
        sid?: string;
        auth_time?: number;
        acr?: string;
        amr?: string[];
        lax_staff_platforms?: ("bid" | "shop")[];
      }>)
    | undefined;
};

export type Auth = {
  handler: (request: Request) => Promise<Response>;
  api: {
    getJwks(): Promise<{ keys: unknown[] }>;
    getSession(input: {
      headers: Headers;
      query?: { disableCookieCache?: boolean };
    }): Promise<{
      session?: { id?: string } | null;
      user?: { id?: string; twoFactorEnabled?: boolean | null } | null;
    } | null>;
    /**
     * Server-only: the HTTP route `/link-social` is switched off (see DISABLED_AUTH_ENDPOINT_PATHS).
     * The issuer's account-action hand-off calls this for the person whose session `headers` carry,
     * and answers with the response so the round trip's cookies can be passed on.
     */
    linkSocialAccount(input: {
      headers: Headers;
      body: {
        provider: "google" | "apple";
        callbackURL: string;
        errorCallbackURL: string;
        disableRedirect: true;
        /** Kept in the link's state; `{ accountAction: true }` marks the issuer's hand-off. */
        additionalData?: Record<string, unknown>;
      };
      asResponse: true;
    }): Promise<Response>;
    /** Server-only (no HTTP route): decrypts the stored backup codes for a user. */
    viewBackupCodes(input: { body: { userId: string } }): Promise<{ backupCodes: string[] }>;
    /**
     * Server-only (no HTTP route): replaces the stored backup codes and returns the new ones, or
     * null when the person has no two-step verification. See buildRegenerateBackupCodesPlugin.
     */
    regenerateBackupCodes(input: {
      body: { userId: string };
    }): Promise<{ backupCodes: string[] | null }>;
    signUpEmail(input: {
      body: { name: string; email: string; password: string; callbackURL?: string };
    }): Promise<{
      user?: { id?: string } | null;
    } | null>;
    requestPasswordReset(input: {
      body: { email: string; redirectTo?: string };
    }): Promise<unknown>;
    sendVerificationEmail(input: {
      body: { email: string; callbackURL?: string };
    }): Promise<unknown>;
  };
} & Record<string, unknown>;

export function createSocialProviders(
  env: Pick<
    AuthEnv,
    "googleClientId" | "googleClientSecret" | "appleClientId" | "appleClientSecret"
  >,
) {
  return {
    ...(env.googleClientId && env.googleClientSecret
      ? {
          google: {
            clientId: env.googleClientId,
            clientSecret: env.googleClientSecret,
          },
        }
      : {}),
    ...(env.appleClientId && env.appleClientSecret
      ? {
          apple: {
            clientId: env.appleClientId,
            clientSecret: env.appleClientSecret,
          },
        }
      : {}),
  };
}

export function createAuth(env: AuthEnv): Auth {
  const issuer = env.issuerURL ?? env.baseURL;
  const socialProviders = createSocialProviders(env);
  const jwtAudience = env.jwtAudience ?? DEFAULT_JWT_AUDIENCE;
  const totpIssuer = env.totpIssuer ?? "LAX";
  const sessionsSettingsUrl =
    env.sessionsSettingsUrl ??
    `${(env.webOrigin ?? "https://lax.bid").replace(/\/$/, "")}/dashboard/settings/sessions`;
  const { ports } = env;
  const hookDeps: AuthHookDeps = {
    ports: {
      subjectStatusReader: ports.subjectStatusReader,
      accountLinkReader: ports.accountLinkReader,
      phoneNumberStore: ports.phoneNumberStore,
      email: ports.email,
      securityNotices: ports.securityNotices,
      twoFactorPolicyStore: ports.twoFactorPolicyStore,
      events: ports.events,
    },
    onUserCreated: env.onUserCreated,
    onAccountCreated: env.onAccountCreated,
    onUserUpdated: env.onUserUpdated,
    enableNewDeviceLoginEmail: env.enableNewDeviceLoginEmail,
    readDeviceHash: env.readDeviceHash,
    forgetDeviceMarker: env.forgetDeviceMarker,
    blockNewUserRegistration: env.blockNewUserRegistration,
    sessionExpiry: env.sessionExpiry,
    revokeAllSessions: env.revokeAllSessions,
    onSocialPolicyReadFailed: env.onSocialPolicyReadFailed,
  };

  // The library instance is built after the blocks that need its context, so they read it lazily.
  const instance: {
    current?: {
      $context: Promise<AccountSetupContext>;
      api: { getSession(input: { headers: Headers }): Promise<{ user: { id: string } } | null> };
    };
  } = {};
  const context = async () => {
    if (!instance.current) throw new Error("auth is not ready");
    return instance.current.$context;
  };
  const sendAccountSetupLink = buildAccountSetupLinkSender({
    context,
    credentialEmail: ports.credentialEmail,
    issuerUrl: issuer,
    expiresInSec: AUTH_TIMINGS.resetPasswordExpiresSec,
    verificationExpiresInSec: AUTH_TIMINGS.emailVerificationExpiresSec,
  });
  const emailVerification = buildEmailVerificationBlock({
    email: ports.email,
    credentialEmail: ports.credentialEmail,
    onEmailVerified: env.onEmailVerified,
    sendAccountSetupLink,
    hasSessionFor: async (request, userId) => {
      if (!request || !instance.current) return false;
      const session = await instance.current.api
        .getSession({ headers: request.headers })
        .catch(() => null);
      return session?.user.id === userId;
    },
  });

  const auth = betterAuth({
    secret: env.secret,
    baseURL: issuer,
    basePath: "/api/auth",
    disabledPaths: [...DISABLED_AUTH_ENDPOINT_PATHS],
    // A refused link or provider round trip ends on the issuer's own page, with the code only;
    // without this the library shows its own page or a bare JSON error.
    onAPIError: { errorURL: `${issuer}${ACCOUNT_ACTION_DONE_PATH}` },
    trustedOrigins: env.trustedOrigins,
    database: env.database,
    // Rate limiting is enforced once, at the issuer boundary, by the
    // Redis-backed createAuthIssuerRateLimitMiddleware using
    // AUTH_RATE_LIMIT_POLICY. Better Auth's production default is an
    // independent per-process memory limiter and must remain disabled.
    rateLimit: { enabled: false },
    socialProviders,
    account: {
      accountLinking: {
        enabled: true,
        /** Empty: do not treat Google/Apple as "trusted" for linking without `email_verified`. */
        trustedProviders: [],
        /** Better Auth only counts account rows; we enforce the full sign-in pool in delete.before. */
        allowUnlinkingAll: true,
        /**
         * An existing account whose own email was never confirmed reaches our link policy
         * instead of being refused before it (SM5). The policy in `account.create.before` is the
         * only gate for that case; the provider's own email must still be verified.
         */
        requireLocalEmailVerified: false,
        /**
         * SM3: a link the person starts from Security, after confirming it is them, may use a
         * different address (Apple's "Hide my email", or a Google address that is not the LAX
         * one). It affects only those links: Better Auth's own link endpoints are switched off,
         * so the issuer's hand-off is the one way in, and sign-in never joins by a different
         * address (that is decided by the policy in `account.create.before`).
         */
        allowDifferentEmails: true,
      },
      additionalFields: {
        /** The address the provider reported, sealed at rest by the database adapter. */
        providerEmail: { type: "string", required: false, input: false },
        providerEmailHidden: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
      },
    },
    user: {
      additionalFields: {
        phoneNumber: {
          type: "string",
          required: false,
          input: false,
        },
        phoneNumberVerified: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
      },
    },
    emailAndPassword: buildEmailAndPasswordBlock({
      email: ports.email,
      credentialEmail: ports.credentialEmail,
      securityNotices: ports.securityNotices,
      requireEmailVerification: env.requireEmailVerification,
      revokeAllSessions: env.revokeAllSessions,
      sessionsSettingsUrl,
      confirmEmailAfterReset: async (authUser) => {
        const { internalAdapter } = await context();
        await internalAdapter.updateUser(authUser.id, { emailVerified: true });
        await internalAdapter.deleteVerificationByIdentifier(setupCutoffIdentifier(authUser.id));
        await emailVerification.afterEmailVerification(authUser);
      },
      onExistingUserSignUp: buildExistingAccountSignUpNotice({
        credentialEmail: ports.credentialEmail,
        sendAccountSetupLink,
        issuerUrl: issuer,
        onFailure: (userId, error) =>
          console.error("[auth] existing-account sign-up email failed", {
            userId,
            error: error instanceof Error ? error.message : String(error),
          }),
      }),
    }),
    emailVerification,
    databaseHooks: buildDatabaseHooks(hookDeps),
    session: {
      expiresIn: AUTH_TIMINGS.sessionExpiresSec,
      updateAge: AUTH_TIMINGS.sessionUpdateAgeSec,
      cookieCache: {
        enabled: true,
        maxAge: 300,
      },
    },
    plugins: [
      ...(env.passkey ? [buildPasskeyPlugin(env.passkey.config, env.passkey.ports)] : []),
      buildSocialSignInPolicyPlugin(hookDeps),
      buildSetupCutoffPlugin({ issuerUrl: issuer }),
      ...buildJwtAndOidcPlugins({
        jwksStore: ports.jwksStore,
        accountLinkReader: ports.accountLinkReader,
        phoneNumberStore: ports.phoneNumberStore,
        issuer,
        webOrigin: env.webOrigin,
        jwtAudience,
        totpIssuer,
        credentialEmail: ports.credentialEmail,
        securityNotices: ports.securityNotices,
        phoneVerification: ports.sms,
        onEmailVerified: env.onEmailVerified,
        resolveOidcIdTokenClaims: env.resolveOidcIdTokenClaims,
        breachedPasswordChecker: env.breachedPasswordChecker,
      }),
    ],
    advanced: {
      // `better-auth` unless an environment cookie name prefix is set (test never shares names with live).
      cookiePrefix: betterAuthCookiePrefix(),
      useSecureCookies: env.allowInsecureCookies ? false : undefined,
      ipAddress: {
        ipAddressHeaders: [...AUTH_IP_ADDRESS_HEADERS],
      },
    },
  });
  instance.current = auth as unknown as NonNullable<typeof instance.current>;
  return auth as unknown as Auth;
}

export { AUTH_TIMINGS, DEFAULT_JWT_AUDIENCE } from "./auth-timings.js";
export {
  applyAuthNoStoreHeaders,
  AUTH_NO_STORE_HEADERS,
  AUTH_RATE_LIMIT_POLICY,
  AUTH_ROUTE_PATH,
  DISABLED_AUTH_ENDPOINT_PATHS,
  buildOidcDiscoveryDocument,
  buildTrustedAuthOrigins,
  createAuthNoStoreMiddleware,
  createAuthLifecycleCallbacks,
  JWKS_PATH,
  normalizeAuthIssuerUrl,
  OIDC_DISCOVERY_PATH,
  type AuthLifecycleAccount,
  type AuthLifecycleAdapters,
  type AuthLifecycleCallbacks,
  type AuthLifecycleUser,
  type OidcDiscoveryDocument,
} from "./contracts.js";
export {
  runSignInTurnstileGate,
  isSignInEmailPost,
  isSignInMagicLinkPost,
  type SignInGateRedis,
} from "./sign-in-turnstile-gate.js";
export { verifyTurnstileResponse } from "./turnstile-siteverify.js";
export { stampLastPasswordAuthFromSignInResponse } from "./stamp-last-password-auth.js";
export {
  assertCanUnlinkAccount,
  shouldBlockLastAccountUnlink,
  shouldNotifySocialAccountLinked,
  SOCIAL_ACCOUNT_LINK_SIGNUP_THRESHOLD_MS,
} from "./account-linking.js";
