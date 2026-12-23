export const AUTH_ROUTE_PATH = "/api/auth";

/** Better Auth paths (relative to AUTH_ROUTE_PATH) that must not be exposed. */
export const DISABLED_AUTH_ENDPOINT_PATHS = [
  /**
   * The mobile number is added and changed only through lax account's own routes, which require a
   * recent sign-in. The plugin stays mounted for its user fields, but none of its endpoints are
   * served: they would change the verified number under any live session.
   */
  "/phone-number/send-otp",
  "/phone-number/verify",
  "/phone-number/request-password-reset",
  "/phone-number/reset-password",
  "/sign-in/phone-number",
  /**
   * Adding and removing a Google or Apple sign-in goes only through lax account's one-time hand-off
   * (a ticket, a recent sign-in, one security email). Better Auth's own endpoints would let any
   * live session link a provider account with a different email, or an ID token, with none of
   * that. The issuer's hand-off calls the same code directly, which these paths do not block.
   */
  "/link-social",
  "/unlink-account",
  /**
   * A passkey is listed, named and removed only through lax account's own routes, which keep the
   * last-method rule, end other sessions on removal and send the one security email. The plugin's
   * endpoints would skip all of that. (Creating and signing in are the plugin's own.)
   */
  "/passkey/list-user-passkeys",
  "/passkey/update-passkey",
  "/passkey/delete-passkey",
  /**
   * The JWT plugin's `/token` mints a `lax-bid-api` JWT for any live session, with no scope and
   * no `sid`. Every access token comes from the OIDC token endpoint, which scopes it and binds it
   * to the session, so this one only adds an unscoped credential.
   */
  "/token",
  /**
   * Other sessions are ended only by lax account's own routes, and the password is changed only
   * by its identity job; no screen calls Better Auth's versions. Left mounted, a call made soon
   * after an unfinished sign-in could end every session of the user, the new one included.
   */
  "/revoke-session",
  "/revoke-other-sessions",
  "/revoke-sessions",
  "/change-password",
] as const;
export const JWKS_PATH = "/.well-known/jwks.json";
export const OIDC_DISCOVERY_PATH = "/.well-known/openid-configuration";
export const AUTH_NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
} as const;

/** Shared sliding-window thresholds for every host exposing auth routes. */
export const AUTH_RATE_LIMIT_POLICY = {
  authGeneralWindowSec: 60,
  authGeneralMax: 30,
  sessionReadWindowSec: 60,
  sessionReadMax: 3_000,
  /**
   * Calls that fail client authentication, or carry no client credentials, to lax account's
   * server routes (`/lax/account-*`). Authenticated calls are budgeted per client and grant
   * below, so this per-address ceiling only bounds unauthenticated floods and secret guessing.
   */
  accountRouteWindowSec: 60,
  accountRouteMax: 600,
  /**
   * Server-to-server issuer calls (token, introspect, revoke, `/lax/account-*`,
   * `/lax/data-exports*`) that authenticate as a confidential client. Many visitors reach the
   * issuer through one web server, so these are never counted per address: one budget per client
   * and grant (the refresh token, authorization code, subject token or access token the call
   * carries), and a ceiling per client that bounds a compromised or runaway server. The client
   * ceiling counts only calls that succeed; rejected grants are bounded per visitor by the web
   * servers (see `VISITOR_SIGN_IN_LIMITS` in identity-rp) so one visitor cannot spend it.
   */
  serverClientWindowSec: 60,
  serverClientGrantMax: 120,
  serverClientMax: 6_000,
  /**
   * Failed client authentication is counted per address and client the call names, at the budget
   * of the call's path, so one server sending a wrong secret never refuses the others that reach
   * the issuer from the same address. Per address across clients it is this many times wider.
   */
  serverAuthFailureAddressFactor: 10,
  signInWindowSec: 15 * 60,
  signInMax: 30,
  /** Asking for a passkey challenge (to create one or to sign in), per client address. */
  passkeyOptionsWindowSec: 15 * 60,
  passkeyOptionsMax: 30,
  /** Submitting a passkey response, per client address. */
  passkeyVerifyIpWindowSec: 15 * 60,
  passkeyVerifyIpMax: 10,
  /** Submitting a response for one passkey (one credential), however many addresses it comes from. */
  passkeyVerifyCredentialWindowSec: 60 * 60,
  passkeyVerifyCredentialMax: 20,
  signInEmailWindowSec: 15 * 60,
  signInEmailMax: 5,
  forgotIpWindowSec: 60,
  forgotIpMax: 5,
  forgotEmailWindowSec: 60 * 60,
  forgotEmailMax: 3,
  setupPasswordWindowSec: 60,
  setupPasswordMax: 3,
  /**
   * Failed 2FA code submissions only. Better Auth's per-factor lockout
   * (`failedVerificationCount` / `lockedUntil`) is the primary brute-force
   * control; these are backstops (NIST SP 800-63B 3.2.2). The per-IP ceiling is
   * deliberately loose so one shared office address is not locked out.
   */
  twoFactorAccountWindowSec: 15 * 60,
  twoFactorAccountMax: 10,
  twoFactorIpWindowSec: 15 * 60,
  twoFactorIpMax: 60,
  /**
   * Turning two-factor on or off, reading the enrolment secret and making new backup codes: each
   * re-checks the password, which a stolen session could otherwise guess at. Wrong answers only
   * are counted, per account (whatever the address) and per address, so a person who mistypes
   * and tries again is not locked out. A caller with no session counts against the address only.
   */
  twoFactorManageWindowSec: 15 * 60,
  twoFactorManageMax: 5,
  twoFactorManageIpMax: 30,
  confirmEmailChangeWindowSec: 60,
  confirmEmailChangeMax: 10,
  magicLinkIpWindowSec: 60,
  magicLinkIpMax: 5,
  magicLinkEmailWindowSec: 60 * 60,
  magicLinkEmailMax: 3,
  inviteWindowSec: 60 * 60,
  inviteMax: 30,
  invitePreviewWindowSec: 60,
  invitePreviewMax: 20,
  registerIpWindowSec: 60 * 60,
  registerIpMax: 10,
  registerEmailWindowSec: 60 * 60,
  registerEmailMax: 3,
  sendVerificationIpWindowSec: 60,
  sendVerificationIpMax: 5,
  sendVerificationEmailWindowSec: 60 * 60,
  sendVerificationEmailMax: 3,
  phoneSendOtpWindowSec: 60,
  phoneSendOtpMax: 5,
  phoneSendOtpSubjectWindowSec: 60 * 60,
  phoneSendOtpSubjectMax: 5,
  phoneSendOtpNumberWindowSec: 60 * 60,
  phoneSendOtpNumberMax: 3,
  phoneVerifySubjectWindowSec: 15 * 60,
  phoneVerifySubjectMax: 10,
} as const;

export type OidcDiscoveryDocument = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint: string;
  jwks_uri: string;
  response_types_supported: readonly ["code"];
  response_modes_supported: readonly ["query"];
  grant_types_supported: readonly ["authorization_code", "refresh_token"];
  acr_values_supported: readonly ["urn:mace:incommon:iap:silver", "urn:mace:incommon:iap:bronze"];
  subject_types_supported: readonly ["public"];
  id_token_signing_alg_values_supported: readonly ["RS256"];
  scopes_supported: readonly ["openid", "profile", "email", "offline_access"];
  token_endpoint_auth_methods_supported: readonly [
    "client_secret_basic",
    "client_secret_post",
    "none",
  ];
  claims_supported: readonly [
    "sub",
    "iss",
    "aud",
    "exp",
    "nbf",
    "iat",
    "jti",
    "sid",
    "auth_time",
    "acr",
    "amr",
    "email",
    "email_verified",
    "name",
  ];
  code_challenge_methods_supported: readonly ["S256"];
};

export function normalizeAuthIssuerUrl(url: string): string {
  return url.replace(/\/+$/, "");
}

/** Stable discovery response shared by the dual-hosted API and standalone auth app. */
export function buildOidcDiscoveryDocument(issuerUrl: string): OidcDiscoveryDocument {
  const issuer = normalizeAuthIssuerUrl(issuerUrl);
  const authBase = `${issuer}${AUTH_ROUTE_PATH}`;
  return {
    issuer,
    authorization_endpoint: `${authBase}/oauth2/authorize`,
    token_endpoint: `${authBase}/oauth2/token`,
    userinfo_endpoint: `${authBase}/oauth2/userinfo`,
    jwks_uri: `${issuer}${JWKS_PATH}`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    acr_values_supported: ["urn:mace:incommon:iap:silver", "urn:mace:incommon:iap:bronze"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["RS256"],
    scopes_supported: ["openid", "profile", "email", "offline_access"],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"],
    claims_supported: [
      "sub",
      "iss",
      "aud",
      "exp",
      "nbf",
      "iat",
      "jti",
      "sid",
      "auth_time",
      "acr",
      "amr",
      "email",
      "email_verified",
      "name",
    ],
    code_challenge_methods_supported: ["S256"],
  };
}

export function applyAuthNoStoreHeaders(headers: Headers): void {
  for (const [name, value] of Object.entries(AUTH_NO_STORE_HEADERS)) {
    headers.set(name, value);
  }
}

/** Hono-compatible middleware without coupling the auth package to an HTTP framework. */
export function createAuthNoStoreMiddleware() {
  return async (
    context: { header(name: string, value: string): void },
    next: () => Promise<void>,
  ): Promise<void> => {
    await next();
    for (const [name, value] of Object.entries(AUTH_NO_STORE_HEADERS)) {
      context.header(name, value);
    }
  };
}

export function buildTrustedAuthOrigins(input: {
  webOrigin: string;
  webOrigins?: readonly string[] | undefined;
  additionalOrigins?: readonly string[] | undefined;
}): string[] {
  const origins =
    input.webOrigins && input.webOrigins.length > 0 ? [...input.webOrigins] : [input.webOrigin];
  for (const origin of input.additionalOrigins ?? []) {
    if (!origins.includes(origin)) origins.push(origin);
  }
  return origins;
}

export type AuthLifecycleUser = { id: string; email: string; name: string };
export type AuthLifecycleAccount = { userId: string; providerId: string };

export type AuthLifecycleCallbacks = {
  onUserCreated?: ((user: AuthLifecycleUser) => Promise<void>) | undefined;
  onAccountCreated?: ((account: AuthLifecycleAccount) => Promise<void>) | undefined;
  onEmailVerified?: ((user: AuthLifecycleUser) => Promise<void>) | undefined;
};

export type AuthLifecycleAdapters = {
  markUserForOAuthAttribution?: ((userId: string) => Promise<void>) | undefined;
  ensurePersonalLegalEntity?: ((user: AuthLifecycleUser) => Promise<unknown>) | undefined;
  publishUserRegisteredForAccount?: ((account: AuthLifecycleAccount) => Promise<void>) | undefined;
  completeOAuthAttribution?: ((account: AuthLifecycleAccount) => Promise<void>) | undefined;
  publishUserEmailVerified?: ((user: AuthLifecycleUser) => Promise<void>) | undefined;
  onNonBlockingError?:
    | ((stage: "oauth-attribution", error: unknown, subjectId: string) => void)
    | undefined;
};

/**
 * Defines lifecycle ordering once while leaving database, Redis, and event adapters
 * in each deployable application's composition root.
 */
export function createAuthLifecycleCallbacks(
  adapters: AuthLifecycleAdapters,
): AuthLifecycleCallbacks {
  return {
    onUserCreated: async (user) => {
      if (adapters.markUserForOAuthAttribution) {
        await adapters.markUserForOAuthAttribution(user.id).catch((error: unknown) => {
          adapters.onNonBlockingError?.("oauth-attribution", error, user.id);
        });
      }
      await adapters.ensurePersonalLegalEntity?.(user);
    },
    onAccountCreated:
      adapters.completeOAuthAttribution || adapters.publishUserRegisteredForAccount
        ? async (account) => {
            await adapters.publishUserRegisteredForAccount?.(account);
            if (adapters.completeOAuthAttribution) {
              await adapters.completeOAuthAttribution(account).catch((error: unknown) => {
                adapters.onNonBlockingError?.("oauth-attribution", error, account.userId);
              });
            }
          }
        : undefined,
    onEmailVerified: adapters.publishUserEmailVerified
      ? async (user) => {
          await adapters.publishUserEmailVerified?.(user);
        }
      : undefined,
  };
}
