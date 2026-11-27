import {
  AUTH_RATE_LIMIT_POLICY,
  type EmailSender,
  type HostedAuthCapabilities,
  type SecurityNoticePublisher,
  type SessionStampStore,
  type SmsSender,
  type SocialSubjectPorts,
  type createAuth,
  createAuthNoStoreMiddleware,
  readSocialSubject,
  runSignInTurnstileGate,
  stampLastPasswordAuthFromSignInResponse,
} from "@auction/auth";
import {
  ACCOUNT_ACTION_DONE_PATH,
  FIRST_PARTY_SSF_EVENT_TYPES,
  buildOidcDiscoveryDocument,
} from "@auction/identity-contracts";
import type { IdentityDatabase } from "@auction/identity-db";
import type { Hono } from "hono";
import { cors } from "hono/cors";
import type { Redis } from "ioredis";
import type pino from "pino";
import type { AuthAppEnv } from "../env.js";
import { withAlertingLog } from "../infrastructure/alerting-log.js";
import type { ClientIpResolver } from "../infrastructure/client-ip.js";
import { readAccountSecurityBaseFacts } from "../infrastructure/drizzle-account-security-facts.reader.js";
import { RedisAccountActionTicketStore } from "../infrastructure/redis-account-action-ticket.store.js";
import {
  type TwoFactorAuthorizeGate,
  createTwoFactorAuthorizeGateMiddleware,
} from "../infrastructure/two-factor-authorize-gate.middleware.js";
import { DEFAULT_LAX_ACCOUNT_ORIGIN } from "../lax-account-origin.js";
import {
  createAuthIssuerRateLimitMiddleware,
  createMagicLinkIssuerRateLimitMiddleware,
  createPasskeyIssuerRateLimitMiddleware,
  createSendVerificationIssuerRateLimitMiddleware,
} from "../middleware/auth-rate-limit.js";
import { createAuthRouteCorsMiddleware } from "../middleware/auth-route-cors.js";
import { createIdTokenRenewalMiddleware } from "../middleware/id-token-renewal.js";
import {
  createOAuthTokenRequestContextMiddleware,
  getOAuthTokenRequestContext,
} from "../middleware/oauth-token-request-context.js";
import { createOidcClientPolicyMiddleware } from "../middleware/oidc-client-policy.js";
import {
  type RefreshReplayRedis,
  createRefreshReplayGateMiddleware,
} from "../middleware/refresh-replay-gate.js";
import { createResilientSlidingWindowStore } from "../middleware/resilient-sliding-window-store.js";
import { createAccountActionPasskeyRoutes } from "../routes/account-action-passkey.routes.js";
import { createAccountActionRoutes } from "../routes/account-action.routes.js";
import { createAccountAddressRoutes } from "../routes/account-addresses.routes.js";
import { createAccountBackupCodesRoutes } from "../routes/account-backup-codes.routes.js";
import { createAccountContactRoutes } from "../routes/account-contact.routes.js";
import { createAccountDataExportRoutes } from "../routes/account-data-exports.routes.js";
import { createAccountDeletionRoutes } from "../routes/account-deletion.routes.js";
import { createAccountIdentityRoutes } from "../routes/account-identity.routes.js";
import { createAccountPasswordRoutes } from "../routes/account-password.routes.js";
import { createAccountSecurityFactsRoutes } from "../routes/account-security-facts.routes.js";
import { createAccountSignInMethodsRoutes } from "../routes/account-sign-in-methods.routes.js";
import { createOauthTokenManagementRoutes } from "../routes/oauth-token-management.routes.js";
import { createRpInitiatedLogoutRoutes } from "../routes/rp-initiated-logout.routes.js";
import { createSsfRoutes } from "../routes/ssf.routes.js";
import { createTokenExchangeRoutes } from "../routes/token-exchange.routes.js";
import { createWhiteLabelSignInRoutes } from "../routes/white-label-sign-in.routes.js";
import { AccountActionService } from "../services/account-action.service.js";
import { AccountBackupCodesService } from "../services/account-backup-codes.service.js";
import { AccountContactService } from "../services/account-contact.service.js";
import type { AccountDeletionService } from "../services/account-deletion.service.js";
import { AccountIdentityService } from "../services/account-identity.service.js";
import { AccountPasswordService } from "../services/account-password.service.js";
import { AccountPhoneService } from "../services/account-phone.service.js";
import { AccountSecurityFactsService } from "../services/account-security-facts.service.js";
import { AccountSignInMethodsService } from "../services/account-sign-in-methods.service.js";
import type { DurableSecurityEffects } from "../services/durable-security-effects.js";
import type { EmailChangeService } from "../services/email-change.service.js";
import type { IdentityOperationsService } from "../services/identity-operations.service.js";
import type { PasskeyEnrolmentGrants } from "../services/passkey-enrolment-grant.js";
import { RecentSessionGuard } from "../services/recent-session-guard.js";
import type { IRefreshTokenFamilyRepository } from "../services/refresh-token-family.ports.js";
import type { RefreshedIdTokenService } from "../services/refreshed-id-token.service.js";
import { IDENTIFY_ONLY } from "../services/session-read-query.js";
import { hasStaffMarker } from "../services/staff-marker.js";
import type { SubjectExportService } from "../services/subject-export.service.js";
import { createSubjectReadRateLimiter } from "../services/subject-read-rate-limiter.js";
import type { TwoFactorRequirementReader } from "../services/two-factor-requirement.service.js";
import type { AuthRouteServicesSlice } from "./auth-container-slices.js";
import type { AuthRequestHandler } from "./create-auth-request-handler.js";
import type { BrowserSignIns } from "./create-browser-sign-ins.js";
import { createIdentityAddressService } from "./create-identity-address-service.js";

type Counter = { inc(labels: Record<string, string>): void };

export type OidcRouteMountOptions = {
  env: AuthAppEnv;
  db: IdentityDatabase;
  sessionStampStore: SessionStampStore;
  readTwoFactorRequirement: TwoFactorRequirementReader;
  /** The one two-step gate; the request handler runs the same gate on every issued code. */
  twoFactorAuthorizeGate: TwoFactorAuthorizeGate;
  redis: Redis;
  log: pino.Logger;
  auth: ReturnType<typeof createAuth>;
  webOrigins: string[];
  retryResponseCrypto?: { seal(value: string): string; open(value: string): string } | undefined;
  refreshFamilies: IRefreshTokenFamilyRepository;
  /** Renews the ID token on refresh, so clients never hold an expired one after rotating. */
  idTokenRenewal: Pick<RefreshedIdTokenService, "rememberIssued" | "renew">;
  /** Signing out of one browser, refresh refused after the sign-in ends, tokens bound to their sign-in. */
  browserSignIns: Pick<BrowserSignIns, "signOut" | "refreshGuard" | "tokenBinding">;
  replay: RefreshReplayRedis;
  clientIp: ClientIpResolver;
  services: AuthRouteServicesSlice;
  identityOperations: IdentityOperationsService;
  /** What the hosted pages are built from, so the issuer's own pages match the sign-in pages. */
  hostedCapabilities: HostedAuthCapabilities;
  /** Permission to make a passkey, given when the hand-off for adding one is spent. */
  passkeyGrants: Pick<PasskeyEnrolmentGrants, "grant" | "holds" | "createdPasskey">;
  /** What the Google and Apple rules read about a person: staff markers and two-step. */
  socialSubjectPorts: SocialSubjectPorts;
  emailChange: EmailChangeService;
  accountDeletion: AccountDeletionService;
  subjectExports: SubjectExportService;
  emailSender: EmailSender;
  securityNotices: SecurityNoticePublisher;
  durableSecurityEffects: Pick<DurableSecurityEffects, "settle">;
  /** The SMS provider the phone plugin sends through; the console in development. */
  phoneVerification: SmsSender;
  authHandler: AuthRequestHandler;
  metrics: {
    refreshRotationOutcomes: Counter;
    tokenExchangeOutcomes: Counter;
  };
};

export function mountOidcRoutes(app: Hono, options: OidcRouteMountOptions): void {
  const { env, services } = options;
  const issuer = env.OIDC_ISSUER_URL.replace(/\/+$/, "");
  app.use("/.well-known/*", cors({ origin: "*", maxAge: 60 }));
  app.use("/api/auth/*", createOidcClientPolicyMiddleware());
  app.use(
    "/api/auth/*",
    createTwoFactorAuthorizeGateMiddleware({
      auth: options.auth,
      gate: options.twoFactorAuthorizeGate,
    }),
  );
  app.use("/api/auth/*", createAuthRouteCorsMiddleware(options.webOrigins));
  app.use("/api/auth/oauth2/token", createOAuthTokenRequestContextMiddleware());
  app.use(
    "/api/auth/*",
    createRefreshReplayGateMiddleware({
      families: options.refreshFamilies,
      signIns: options.browserSignIns.refreshGuard,
      onOutcome: (outcome) => options.metrics.refreshRotationOutcomes.inc({ outcome }),
      ...(options.retryResponseCrypto ? { retryResponseCrypto: options.retryResponseCrypto } : {}),
      replay: options.replay,
    }),
  );
  // Inside the replay gate, so a refresh retried within its grace window replays the renewed token.
  app.use(
    "/api/auth/*",
    createIdTokenRenewalMiddleware({
      renewal: options.idTokenRenewal,
      signIns: options.browserSignIns.tokenBinding,
      onOutcome: (outcome, error) => {
        if (outcome === "failed") options.log.warn({ err: error }, "id_token_renewal_failed");
      },
    }),
  );
  app.use("/api/auth/*", createAuthNoStoreMiddleware());
  const rateLimitStore = createResilientSlidingWindowStore(
    options.redis,
    withAlertingLog(options.log),
  );
  app.use(
    "/api/auth/*",
    createSendVerificationIssuerRateLimitMiddleware(rateLimitStore, options.clientIp),
  );
  app.use(
    "/api/auth/*",
    createAuthIssuerRateLimitMiddleware(rateLimitStore, options.clientIp, {
      authenticateServerClient: (clientId, clientSecret) =>
        services.oidc.confidentialClients.authenticate(clientId, clientSecret),
      resolveSubjectId: async (headers) => {
        const session = await options.auth.api.getSession({ headers, query: IDENTIFY_ONLY });
        return session?.user?.id ?? null;
      },
    }),
  );
  app.use(
    "/api/auth/*",
    createMagicLinkIssuerRateLimitMiddleware(rateLimitStore, options.clientIp),
  );
  app.use("/api/auth/*", createPasskeyIssuerRateLimitMiddleware(rateLimitStore, options.clientIp));
  app.get("/.well-known/jwks.json", async (c) => {
    c.header("Cache-Control", "public, max-age=60");
    return c.json(await options.auth.api.getJwks());
  });
  app.get("/.well-known/apple-developer-domain-association.txt", (c) => {
    if (!env.APPLE_DOMAIN_ASSOCIATION) {
      return c.text("Apple domain association file is not configured.", 404);
    }
    c.header("Cache-Control", "public, max-age=3600");
    return c.text(env.APPLE_DOMAIN_ASSOCIATION, 200, {
      "Content-Type": "text/plain; charset=utf-8",
    });
  });
  app.get("/.well-known/openid-configuration", (c) => {
    c.header("Cache-Control", "public, max-age=60");
    return c.json(buildOidcDiscoveryDocument(env.OIDC_ISSUER_URL));
  });
  app.get("/.well-known/ssf-configuration", (c) => {
    c.header("Cache-Control", "public, max-age=60");
    return c.json({
      spec_version: "1_0",
      issuer,
      jwks_uri: `${issuer}/.well-known/jwks.json`,
      delivery_methods_supported: ["urn:ietf:rfc:8935"],
      events_supported: FIRST_PARTY_SSF_EVENT_TYPES,
      configuration_endpoint: `${issuer}/ssf/stream`,
      status_endpoint: `${issuer}/ssf/status`,
      verification_endpoint: `${issuer}/ssf/verification`,
      authorization_schemes: [{ spec_urn: "urn:ietf:rfc:6749" }],
      default_subjects: "ALL",
    });
  });
  app.route(
    "/ssf",
    createSsfRoutes({
      clients: services.oidc.confidentialClients,
      service: services.ssf.streams,
    }),
  );
  app.route(
    "/api/auth",
    createOauthTokenManagementRoutes({
      clients: services.oidc.confidentialClients,
      tokens: services.oidc.tokenManagement,
      logout: services.oidc.logout,
    }),
  );
  const accountSecurityFacts = new AccountSecurityFactsService(
    {
      readBaseFacts: (subjectId) => readAccountSecurityBaseFacts(options.db, subjectId),
      // Better Auth decrypts the stored codes (and the at-rest envelope beneath them); only
      // the length leaves this closure.
      countBackupCodes: async (subjectId) =>
        (await options.auth.api.viewBackupCodes({ body: { userId: subjectId } })).backupCodes
          .length,
    },
    (error) => options.log.warn({ err: error }, "account_backup_code_count_failed"),
  );
  app.route(
    "/api/auth",
    createAccountSecurityFactsRoutes({
      clients: services.oidc.confidentialClients,
      tokens: services.oidc.tokenManagement,
      facts: accountSecurityFacts,
      rateLimit: createSubjectReadRateLimiter({
        redis: options.redis,
        keyPrefix: "rl:auth-issuer:account-security-facts",
        windowSec: 60,
        max: 60,
        onError: (error) =>
          options.log.warn({ err: error }, "account_facts_rate_limit_unavailable"),
      }),
      onReadFailure: (error) => options.log.error({ err: error }, "account_security_facts_failed"),
    }),
  );
  const accountRateLimit = (name: string, max: number) =>
    createSubjectReadRateLimiter({
      redis: options.redis,
      keyPrefix: `rl:auth-issuer:${name}`,
      windowSec: 60,
      max,
      onError: (error) =>
        options.log.warn({ err: error }, "account_identity_rate_limit_unavailable"),
    });
  app.route(
    "/api/auth",
    createAccountIdentityRoutes({
      clients: services.oidc.confidentialClients,
      tokens: services.oidc.tokenManagement,
      identity: new AccountIdentityService({
        operations: options.identityOperations,
        durable: options.durableSecurityEffects,
      }),
      readRateLimit: accountRateLimit("account-identity-read", 120),
      writeRateLimit: accountRateLimit("account-identity-write", 20),
      onFailure: (error) => options.log.error({ err: error }, "account_identity_request_failed"),
    }),
  );
  app.route(
    "/api/auth",
    createAccountAddressRoutes({
      clients: services.oidc.confidentialClients,
      tokens: services.oidc.tokenManagement,
      addresses: createIdentityAddressService(options.db),
      sessions: new RecentSessionGuard(options.identityOperations),
      readRateLimit: accountRateLimit("account-addresses-read", 120),
      writeRateLimit: accountRateLimit("account-addresses-write", 20),
      onFailure: (error) => options.log.error({ err: error }, "account_addresses_request_failed"),
    }),
  );
  app.route(
    "/api/auth",
    createAccountBackupCodesRoutes({
      clients: services.oidc.confidentialClients,
      tokens: services.oidc.tokenManagement,
      backupCodes: new AccountBackupCodesService({
        operations: options.identityOperations,
        // Better Auth generates, encrypts and stores the codes; only the new set leaves it.
        regenerate: async (subjectId) =>
          (await options.auth.api.regenerateBackupCodes({ body: { userId: subjectId } }))
            .backupCodes,
        notices: options.securityNotices,
      }),
      // Each regeneration ends the old codes, so it is capped well below the other changes.
      rateLimit: createSubjectReadRateLimiter({
        redis: options.redis,
        keyPrefix: "rl:auth-issuer:account-backup-codes",
        windowSec: 3600,
        max: 10,
        failClosed: true,
        onError: (error) =>
          options.log.warn({ err: error }, "account_backup_codes_rate_limit_unavailable"),
      }),
      onFailure: (error) => options.log.error({ err: error }, "account_backup_codes_failed"),
    }),
  );
  app.route(
    "/api/auth",
    createAccountPasswordRoutes({
      clients: services.oidc.confidentialClients,
      tokens: services.oidc.tokenManagement,
      password: new AccountPasswordService({
        operations: options.identityOperations,
        durable: options.durableSecurityEffects,
        notices: options.securityNotices,
      }),
      // The current password is checked on every call, so guesses are capped hard, and a limiter
      // outage refuses rather than allowing unlimited tries.
      rateLimit: createSubjectReadRateLimiter({
        redis: options.redis,
        keyPrefix: "rl:auth-issuer:account-password-change",
        windowSec: 15 * 60,
        max: 8,
        failClosed: true,
        onError: (error) =>
          options.log.warn({ err: error }, "account_password_rate_limit_unavailable"),
      }),
      onFailure: (error) => options.log.error({ err: error }, "account_password_change_failed"),
    }),
  );
  const signInMethodsAvailable = {
    google: Boolean(options.env.GOOGLE_CLIENT_ID && options.env.GOOGLE_CLIENT_SECRET),
    apple: Boolean(options.env.APPLE_CLIENT_ID && options.env.APPLE_CLIENT_SECRET),
    // Passkeys are on when the environment turns them on: the issuer can then create and check them.
    passkey: options.env.PASSKEYS_ENABLED,
  };
  const accountOrigin = (env.LAX_ACCOUNT_ORIGIN ?? DEFAULT_LAX_ACCOUNT_ORIGIN).replace(/\/+$/, "");
  /** The issuer session the browser's cookie holds, reduced to the two ids the routes need. */
  const readBrowserSession = async (headers: Headers) => {
    const found = await options.auth.api.getSession({ headers, query: IDENTIFY_ONLY });
    const sessionId = found?.session?.id;
    const userId = found?.user?.id;
    return sessionId && userId ? { session: { id: sessionId }, user: { id: userId } } : null;
  };
  const accountActions = new AccountActionService({
    tickets: new RedisAccountActionTicketStore(options.redis),
    grants: options.passkeyGrants,
    operations: options.identityOperations,
    readSubject: async (subjectId) => ({
      isStaff: (await readSocialSubject(options.socialSubjectPorts, subjectId)).isStaff,
    }),
    available: signInMethodsAvailable,
    issuerOrigin: issuer,
  });
  app.route(
    "/",
    createAccountActionRoutes({
      actions: accountActions,
      getSession: readBrowserSession,
      startLink: async (provider, headers) => {
        const done = `${issuer}${ACCOUNT_ACTION_DONE_PATH}?provider=${provider}`;
        const response = await options.auth.api.linkSocialAccount({
          headers,
          body: {
            provider,
            callbackURL: done,
            errorCallbackURL: done,
            disableRedirect: true,
            // The mark the link policy looks for: a link without it did not come from here.
            additionalData: { accountAction: true },
          },
          asResponse: true,
        });
        if (!response.ok) throw new Error(`link_social_failed_${response.status}`);
        const { url } = (await response.json()) as { url?: string };
        if (!url) throw new Error("link_social_no_url");
        return { url, cookies: response.headers.getSetCookie() };
      },
      accountOrigin,
      // The ticket is single-use and the people it serves are signed in: this only bounds floods.
      rateLimit: accountRateLimit("account-action", 30),
      clientKey: (c) => options.clientIp(c) ?? "unknown",
      onFailure: (error) => options.log.error({ err: error }, "account_action_failed"),
    }),
  );
  const signInMethods = new AccountSignInMethodsService({
    operations: options.identityOperations,
    durable: options.durableSecurityEffects,
    notices: options.securityNotices,
    available: signInMethodsAvailable,
    isStaff: (subjectId) => hasStaffMarker(options.socialSubjectPorts, subjectId),
    onStaffCheckFailed: (error) =>
      options.log.warn({ err: error }, "account_sign_in_methods_staff_check_failed"),
  });
  if (env.PASSKEYS_ENABLED) {
    app.route(
      "/",
      createAccountActionPasskeyRoutes({
        capabilities: options.hostedCapabilities,
        getSession: readBrowserSession,
        grants: options.passkeyGrants,
        methods: signInMethods,
        issuerOrigin: issuer,
        accountOrigin,
        rateLimit: accountRateLimit("account-action-passkey", 30),
        clientKey: (c) => options.clientIp(c) ?? "unknown",
        onFailure: (error) => options.log.error({ err: error }, "account_action_passkey_failed"),
      }),
    );
  }
  app.route(
    "/api/auth",
    createAccountSignInMethodsRoutes({
      clients: services.oidc.confidentialClients,
      tokens: services.oidc.tokenManagement,
      methods: signInMethods,
      actions: accountActions,
      readRateLimit: accountRateLimit("account-sign-in-methods-read", 120),
      writeRateLimit: accountRateLimit("account-sign-in-methods-write", 10),
      onFailure: (error) =>
        options.log.error({ err: error }, "account_sign_in_methods_request_failed"),
    }),
  );
  const phoneRules = AUTH_RATE_LIMIT_POLICY;
  const strictRateLimit = (name: string, windowSec: number, max: number) =>
    createSubjectReadRateLimiter({
      redis: options.redis,
      keyPrefix: `rl:auth-issuer:${name}`,
      windowSec,
      max,
      // A code is a paid SMS and the code space is small: with Redis down, refuse rather than
      // allow unlimited sends or guesses.
      failClosed: true,
      onError: (error) =>
        options.log.warn({ err: error }, "account_contact_rate_limit_unavailable"),
    });
  app.route(
    "/api/auth",
    createAccountContactRoutes({
      clients: services.oidc.confidentialClients,
      tokens: services.oidc.tokenManagement,
      contact: new AccountContactService({
        operations: options.identityOperations,
        emailChange: options.emailChange,
        phoneAvailable: () => options.phoneVerification.isConfigured(),
      }),
      phone: new AccountPhoneService({
        operations: options.identityOperations,
        sms: options.phoneVerification,
        notices: options.securityNotices,
      }),
      emailChange: options.emailChange,
      readRateLimit: accountRateLimit("account-contact-read", 120),
      // Each start sends two emails, to an address the person typed.
      emailChangeRateLimit: strictRateLimit("account-email-change", 60 * 60, 5),
      phoneSendRateLimit: strictRateLimit(
        "account-phone-send",
        phoneRules.phoneSendOtpSubjectWindowSec,
        phoneRules.phoneSendOtpSubjectMax,
      ),
      phoneNumberRateLimit: strictRateLimit(
        "account-phone-number",
        phoneRules.phoneSendOtpNumberWindowSec,
        phoneRules.phoneSendOtpNumberMax,
      ),
      phoneVerifyRateLimit: strictRateLimit(
        "account-phone-verify",
        phoneRules.phoneVerifySubjectWindowSec,
        phoneRules.phoneVerifySubjectMax,
      ),
      phoneRemoveRateLimit: strictRateLimit("account-phone-remove", 60 * 60, 10),
      onFailure: (error) => options.log.error({ err: error }, "account_contact_request_failed"),
    }),
  );
  app.route(
    "/api/auth",
    createAccountDeletionRoutes({
      clients: services.oidc.confidentialClients,
      tokens: services.oidc.tokenManagement,
      deletion: options.accountDeletion,
      // Each read asks every product, so it gets a smaller budget than other reads.
      statusRateLimit: accountRateLimit("account-deletion-status", 30),
      changeRateLimit: strictRateLimit("account-deletion-change", 60 * 60, 10),
      onFailure: (error) => options.log.error({ err: error }, "account_deletion_request_failed"),
    }),
  );
  app.route(
    "/api/auth",
    createAccountDataExportRoutes({
      clients: services.oidc.confidentialClients,
      tokens: services.oidc.tokenManagement,
      exports: options.subjectExports,
      readRateLimit: accountRateLimit("account-data-exports-read", 60),
      // Each request starts a job that reads from every product; each download opens a signed link.
      changeRateLimit: strictRateLimit("account-data-exports-change", 60 * 60, 20),
      onFailure: (error) => options.log.error({ err: error }, "account_data_export_failed"),
    }),
  );
  app.route(
    "/api/auth",
    createTokenExchangeRoutes({
      clients: services.oidc.confidentialClients,
      service: services.oidc.tokenExchange,
      onOutcome: (outcome) => options.metrics.tokenExchangeOutcomes.inc({ outcome }),
    }),
  );
  if (env.ATG_SSO_ENABLED) {
    app.route(
      "/",
      createWhiteLabelSignInRoutes({
        webOrigin: env.WEB_ORIGIN.replace(/\/+$/, ""),
        logoutHosts: new Set([
          ...env.ATG_SSO_RETURN_HOSTS,
          ...(env.ATG_SSO_IDENTITY_URL ? [new URL(env.ATG_SSO_IDENTITY_URL).hostname] : []),
        ]),
        rateLimit: createAuthIssuerRateLimitMiddleware(rateLimitStore, options.clientIp),
        authHandler: options.authHandler,
        signOutUrl: `${issuer}/api/auth/sign-out`,
        signOut: options.browserSignIns.signOut,
        currentSession: async (headers) => {
          const session = await options.auth.api.getSession({ headers, query: IDENTIFY_ONLY });
          const subjectId = session?.user?.id;
          const sessionId = session?.session?.id;
          return subjectId && sessionId ? { subjectId, sessionId } : null;
        },
      }),
    );
  }
  app.route(
    "/api/auth",
    createRpInitiatedLogoutRoutes({
      authHandler: options.authHandler,
      signOutUrl: `${issuer}/api/auth/sign-out`,
      verifier: services.oidc.rpInitiatedLogout,
      signOut: options.browserSignIns.signOut,
      revokeIdentitySession: (sessionId) =>
        services.oidc.logout.revokeIdentitySessions([sessionId]),
      currentSession: async (headers) => {
        const session = await options.auth.api.getSession({ headers, query: IDENTIFY_ONLY });
        const subjectId = session?.user?.id;
        const sessionId = session?.session?.id;
        if (!subjectId || !sessionId) return null;
        return { subjectId, sessionId };
      },
    }),
  );
  app.all("/api/auth/*", async (c) =>
    runSignInTurnstileGate({
      incoming: c.req.raw,
      redis: options.redis,
      turnstileSecret: env.TURNSTILE_SECRET_KEY,
      authHandler: (request) =>
        options.authHandler(request, getOAuthTokenRequestContext(c)?.authorizationCode ?? null),
      onEmailPasswordSignInSuccess: (response) =>
        stampLastPasswordAuthFromSignInResponse(options.sessionStampStore, response),
    }),
  );
}
