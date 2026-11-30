import { AUTH_TIMINGS } from "@auction/auth";
import { closeIdentityDb, createIdentityAuthPorts } from "@auction/identity-db";
import { initNodeSentry } from "@auction/observability";
import { serve } from "@hono/node-server";
import pino from "pino";
import { assertAuthAtRestReady, reconcileAuthAtRestMetric } from "./container/auth-health.js";
import { createAuthApp } from "./container/create-auth-app.js";
import { createAuthInfra } from "./container/create-auth-infra.js";
import { createAuthIssuer } from "./container/create-auth-issuer.js";
import { createAuthMetrics } from "./container/create-auth-metrics.js";
import { createAuthRepositories } from "./container/create-auth-repositories.js";
import { createAuthRequestHandler } from "./container/create-auth-request-handler.js";
import { createAuthSchedules } from "./container/create-auth-schedules.js";
import { createBrowserSignIns } from "./container/create-browser-sign-ins.js";
import { createDataRequests } from "./container/create-data-requests.js";
import {
  createDeviceSessions,
  createSessionSnapshots,
} from "./container/create-device-sessions.js";
import { createIdentityAddressService } from "./container/create-identity-address-service.js";
import { createIdentityDeletionPurgeService } from "./container/create-identity-deletion-purge-service.js";
import { createIdentityLifecycleService } from "./container/create-identity-lifecycle-service.js";
import { createIdentityOperationsService } from "./container/create-identity-operations-service.js";
import { createOidcRouteServices } from "./container/create-oidc-route-services.js";
import { createRefreshTokenFamilyRepository } from "./container/create-refresh-token-family-repository.js";
import { createRefreshedIdTokenService } from "./container/create-refreshed-id-token-service.js";
import {
  createDurableCredentialEmail,
  createDurableSecurityEffects,
  createSecurityNoticeService,
} from "./container/create-security-services.js";
import { createSubjectExportService } from "./container/create-subject-export.js";
import { createIssuerTwoFactorAuthorizeGate } from "./container/create-two-factor-authorize-gate.js";
import {
  createBetterAuthAuthorizationRequestStore,
  createIssuedAuthorizationCodeGate,
} from "./container/issued-authorization-code-gate.js";
import { reconcileSigningKeyMetric } from "./container/signing-key-metric.js";
import { loadAuthEnv } from "./env.js";
import { withAlertingLog } from "./infrastructure/alerting-log.js";
import { createPasskeyCounterReader } from "./infrastructure/drizzle-passkey-usage.js";
import { RedisPasskeyEnrolmentGrants } from "./infrastructure/redis-passkey-enrolment-grants.js";
import { createAccountSubjectExportRegistry } from "./infrastructure/subject-export/create-account-subject-export-categories.js";
import { accountEmailChangePage, resolveLaxAccountOrigin } from "./lax-account-origin.js";
import { createInternalIdentityRoutes } from "./routes/internal-identity.routes.js";
import { createAccountAccessClaimsResolver } from "./services/account-access-claims.js";
import { AccountDeletionService } from "./services/account-deletion.service.js";
import { EmailChangeService } from "./services/email-change.service.js";
import { PasskeyEnrolmentEffects } from "./services/passkey-enrolment-effects.js";
import { StaffEmailChangeService } from "./services/staff-email-change.service.js";
import { createSubjectReadRateLimiter } from "./services/subject-read-rate-limiter.js";
import { createTwoFactorRequirementReader } from "./services/two-factor-requirement.service.js";
import { SubjectExportReader } from "./subject-export/subject-export-reader.service.js";

/** LAX Account's production origin, used for the security-notice link when `LAX_ACCOUNT_ORIGIN` is unset. */

const env = loadAuthEnv();
if (env.SENTRY_DSN_AUTH) {
  initNodeSentry({
    dsn: env.SENTRY_DSN_AUTH,
    appEnv: env.APP_ENV,
    nodeEnv: env.NODE_ENV,
    tracesSampleRate: env.NODE_ENV === "production" ? 0.1 : 1,
  });
}
const log = pino({
  level: env.LOG_LEVEL,
  base: { service: "auction-auth", env: env.NODE_ENV },
  timestamp: pino.stdTimeFunctions.isoTime,
});

const infra = createAuthInfra(env, log);
const { db, redis, emailSender, productSubjectUsage, webOrigins, envelope, phoneVerification } =
  infra;
try {
  await assertAuthAtRestReady({ db, crypto: envelope, nodeEnv: env.NODE_ENV });
} catch (error) {
  log.fatal({ error }, "auth startup preflight failed");
  await Promise.allSettled([redis.quit(), closeIdentityDb(db)]);
  throw error;
}
const repositories = createAuthRepositories(db);
const identityPorts = createIdentityAuthPorts(db, {
  envelope: envelope ?? undefined,
});
const readTwoFactorRequirement = createTwoFactorRequirementReader(
  identityPorts.twoFactorPolicyStore,
);
const metrics = createAuthMetrics();
const services = createOidcRouteServices({
  db,
  redis,
  issuer: env.OIDC_ISSUER_URL,
  jwks: infra.jwks,
  authSecret: env.BETTER_AUTH_SECRET,
  recentStepUpMaxAgeSec: AUTH_TIMINGS.recentPasswordProofMaxAgeSec,
  environment: env.APP_ENV,
  deliveryOriginOverrides: env.IDENTITY_DELIVERY_ORIGIN_OVERRIDES,
  log,
  onSessionlessToken: (clientId) => {
    metrics.tokenExchangeSessionlessTokens.inc({ client_id: clientId });
  },
  onBackchannelOutcome: (outcome) => {
    metrics.backchannelDeliveryOutcomes.inc({ outcome });
    if (outcome !== "delivered") log.warn({ outcome }, "backchannel_logout_delivery_outcome");
  },
});
const accountOrigin = resolveLaxAccountOrigin(env.LAX_ACCOUNT_ORIGIN);
const securityNotices = createSecurityNoticeService({
  db,
  email: emailSender,
  secureAccountUrl: `${accountOrigin}/account/security`,
  cancelDeletionUrl: `${accountOrigin}/account/security/delete`,
  dataExportUrl: `${accountOrigin}/account/privacy/download`,
  log,
});
const accountAccessClaims = createAccountAccessClaimsResolver({
  store: identityPorts.twoFactorPolicyStore,
});
const refreshedIdTokens = createRefreshedIdTokenService({
  db,
  redis,
  jwks: infra.jwks,
  authSecret: env.BETTER_AUTH_SECRET,
  accessClaims: accountAccessClaims,
  sealer: envelope ?? undefined,
});
const auth = createAuthIssuer({
  env,
  db,
  redis,
  log,
  email: emailSender,
  credentialEmail: createDurableCredentialEmail({
    db,
    email: emailSender,
    log: withAlertingLog(log),
  }),
  phoneVerification,
  trustedOrigins: webOrigins,
  logout: services.oidc.logout,
  oidcSessions: services.oidc.sessions,
  accountAccessClaims,
  identityEventPublisher: repositories.identityEventPublisher,
  securityNotices,
  onSocialPolicyReadFailed: (error) => {
    metrics.socialPolicyReadFailures.inc();
    log.error(
      { error: error instanceof Error ? error.message : String(error) },
      "social_policy_read_failed",
    );
  },
});
const identityOperations = createIdentityOperationsService({
  db,
  notices: securityNotices,
  productSubjectUsage,
  identityEventPublisher: repositories.identityEventPublisher,
  envelope,
  logout: services.oidc.logout,
});
const durableSecurityEffects = createDurableSecurityEffects({
  db,
  ports: {
    operations: identityOperations,
    logout: services.oidc.logout,
    events: repositories.identityEventPublisher,
    notices: securityNotices,
    email: emailSender,
  },
  log: withAlertingLog(log),
});
const browserSignIns = createBrowserSignIns({
  db,
  redis,
  sealer: envelope ?? undefined,
  logout: services.oidc.logout,
  durable: durableSecurityEffects,
  onActivityFailed: (error) => log.warn({ err: error }, "session_activity_failed"),
  onCapFailed: (error, userId) => log.error({ err: error, userId }, "session_cap_failed"),
});
const emailChange = new EmailChangeService({
  operations: identityOperations,
  email: emailSender,
  notices: securityNotices,
  authSecret: env.BETTER_AUTH_SECRET,
  confirmationPages: {
    bid: `${env.WEB_ORIGIN.replace(/\/+$/, "")}/dashboard/settings/account/confirm`,
    account: accountEmailChangePage(env.LAX_ACCOUNT_ORIGIN),
  },
});
const staffEmailChange = new StaffEmailChangeService({
  operations: identityOperations,
  email: emailSender,
  authSecret: env.BETTER_AUTH_SECRET,
  confirmationPage: accountEmailChangePage(env.LAX_ACCOUNT_ORIGIN),
  secureAccountUrl: `${accountOrigin}/account/security`,
  audit: (entry, message) => log.info(entry, message),
});
const accountDeletion = new AccountDeletionService({
  operations: identityOperations,
  notices: securityNotices,
  products: infra.productDeletionEligibility,
  checkedProducts: env.IDENTITY_DELETION_ELIGIBILITY_PRODUCTS,
  onProductUnavailable: (product, error) =>
    log.warn({ err: error, product }, "account_deletion_product_unavailable"),
});
const subjectExports = createSubjectExportService({
  db,
  env,
  operations: identityOperations,
  events: repositories.identityEventPublisher,
  notices: securityNotices,
});
const dataRequests = createDataRequests(db);
const dataRequestsRateLimit = createSubjectReadRateLimiter({
  redis,
  keyPrefix: "rl:auth-issuer:data-requests",
  windowSec: 60,
  max: 600,
  failClosed: true,
  onError: (error) => log.warn({ err: error }, "data_requests_rate_limit_unavailable"),
});
const identityLifecycle = createIdentityLifecycleService({
  db,
  identityEventPublisher: repositories.identityEventPublisher,
  logout: services.oidc.logout,
});
// One store of permissions to make a passkey, shared by the hand-off that gives them and the
// request handler that asks for them. Passkeys are offered only when the environment turns them on.
const passkeyGrants = new RedisPasskeyEnrolmentGrants(redis);
const twoFactorAuthorizeGate = createIssuerTwoFactorAuthorizeGate({
  db,
  readRequirement: readTwoFactorRequirement,
  issuerOrigin: env.OIDC_ISSUER_URL,
});
const authHandler = createAuthRequestHandler({
  log,
  durable: durableSecurityEffects,
  notices: securityNotices,
  sessionStampStore: identityPorts.sessionStampStore,
  readTwoFactorRequirement,
  auth,
  deviceSessions: createDeviceSessions({
    db,
    auth,
    durable: durableSecurityEffects,
    activity: browserSignIns.activity,
    secrets: { deviceMarker: env.DEVICE_MARKER_SECRET, issuer: env.BETTER_AUTH_SECRET },
    log,
  }),
  sessionSnapshots: createSessionSnapshots(db),
  oidcSessions: services.oidc.sessions,
  issuedCodeGate: createIssuedAuthorizationCodeGate({
    gate: twoFactorAuthorizeGate,
    requests: createBetterAuthAuthorizationRequestStore(auth),
    log,
  }),
  ...(env.PASSKEYS_ENABLED
    ? {
        passkeys: {
          grants: passkeyGrants,
          onRegistered: (input) =>
            new PasskeyEnrolmentEffects({ notices: securityNotices }).registered(input),
          counters: createPasskeyCounterReader(db),
        },
      }
    : {}),
});
const deletionPurge = createIdentityDeletionPurgeService({
  db,
  events: repositories.identityEventPublisher,
  ports: {
    eligibility: accountDeletion,
    notices: securityNotices,
    effects: durableSecurityEffects,
    // The scrub removes the issuer's own sessions and tokens; this ends the products' sessions
    // and sends back-channel logout, retried durably if it fails.
    endSessions: async (userId) => {
      await durableSecurityEffects.settle("identity-deletion-purge", {
        kind: "revoke_subject_tokens",
        userId,
      });
      await durableSecurityEffects.settle("identity-deletion-purge", {
        kind: "publish_session_revoked",
        userId,
      });
    },
    log: withAlertingLog(log),
  },
});
const schedules = await createAuthSchedules({
  db,
  log,
  deletionPurge,
  sessionExpiry: browserSignIns.expirySweep,
  sessionCap: browserSignIns.cap,
  identityOperations,
  logoutDelivery: services.oidc.logoutDelivery,
  securityEffects: durableSecurityEffects,
  ssfStreams: services.ssf.streams,
  ssfDelivery: services.ssf.delivery,
  subjectExports,
  dataRequestRetention: {
    writer: dataRequests.writer,
    retentionDays: env.DATA_REQUEST_CONTACT_RETENTION_DAYS,
  },
  alertLog: withAlertingLog(log),
  ssfEnabled: env.SSF_DELIVERY_ENABLED,
  ssfTimeoutMs: env.SSF_DELIVERY_TIMEOUT_MS,
  ssfMaxAttempts: env.SSF_DELIVERY_MAX_ATTEMPTS,
  onSsfOutcome: (outcome, deliveryId) => {
    metrics.ssfDeliveryOutcomes.inc({ outcome });
    if (outcome !== "delivered") log.warn({ outcome, deliveryId }, "ssf_delivery_outcome");
  },
  reconcileAuthAtRest: () =>
    reconcileAuthAtRestMetric(db, (pending) => metrics.authAtRestPending.set(pending)),
  reconcileSigningKeyMetric: () =>
    reconcileSigningKeyMetric(infra.jwks, metrics.signingKeyCreatedTimestampSeconds),
});
const internal =
  env.IDENTITY_MACHINE_CLIENT_ID && env.IDENTITY_MACHINE_CLIENT_SECRET
    ? {
        redis,
        routes: createInternalIdentityRoutes({
          lifecycle: identityLifecycle,
          operations: identityOperations,
          emailChange,
          accountDeletion,
          redis,
          machineClientId: env.IDENTITY_MACHINE_CLIENT_ID,
          machineClientSecret: env.IDENTITY_MACHINE_CLIENT_SECRET,
          allowMerge: env.IDENTITY_MERGE_ENABLED,
          passkeysEnabled: env.PASSKEYS_ENABLED,
          addresses: {
            addresses: createIdentityAddressService(db),
          },
          ...(env.SUBJECT_EXPORT_MACHINE_CLIENT_ID && env.SUBJECT_EXPORT_MACHINE_CLIENT_SECRET
            ? {
                subjectExport: {
                  exports: subjectExports,
                  reader: new SubjectExportReader(createAccountSubjectExportRegistry(db, envelope)),
                  redis,
                  clientId: env.SUBJECT_EXPORT_MACHINE_CLIENT_ID,
                  clientSecret: env.SUBJECT_EXPORT_MACHINE_CLIENT_SECRET,
                  // Worker reports for one export are few; this caps a runaway retry loop.
                  rateLimit: createSubjectReadRateLimiter({
                    redis,
                    keyPrefix: "rl:auth-issuer:subject-export-progress",
                    windowSec: 60,
                    max: 120,
                    failClosed: true,
                    onError: (error) =>
                      log.warn({ err: error }, "subject_export_progress_rate_limit_unavailable"),
                  }),
                  // A copy is a few dozen pages per person; this caps a runaway loop, not a real run.
                  readRateLimit: createSubjectReadRateLimiter({
                    redis,
                    keyPrefix: "rl:auth-issuer:subject-export-read",
                    windowSec: 60,
                    max: 600,
                    failClosed: true,
                    onError: (error) =>
                      log.warn({ err: error }, "subject_export_read_rate_limit_unavailable"),
                  }),
                  onFailure: (error) => log.error({ err: error }, "subject_export_failed"),
                },
              }
            : {}),
          ...(env.STAFF_EMAIL_CHANGE_MACHINE_CLIENT_ID &&
          env.STAFF_EMAIL_CHANGE_MACHINE_CLIENT_SECRET
            ? {
                staffEmailChange: {
                  changes: staffEmailChange,
                  redis,
                  clientId: env.STAFF_EMAIL_CHANGE_MACHINE_CLIENT_ID,
                  clientSecret: env.STAFF_EMAIL_CHANGE_MACHINE_CLIENT_SECRET,
                  onFailure: (error: unknown) =>
                    log.error({ err: error }, "staff_email_change_failed"),
                },
              }
            : {}),
          ...(env.DATA_REQUESTS_MACHINE_CLIENT_ID && env.DATA_REQUESTS_MACHINE_CLIENT_SECRET
            ? {
                dataRequests: {
                  requests: dataRequests.service,
                  redis,
                  clientId: env.DATA_REQUESTS_MACHINE_CLIENT_ID,
                  clientSecret: env.DATA_REQUESTS_MACHINE_CLIENT_SECRET,
                  // Staff use of the screen is slow; this caps a runaway loop, not a working session.
                  rateLimit: () => dataRequestsRateLimit("staff"),
                  onFailure: (error: unknown) => log.error({ err: error }, "data_requests_failed"),
                },
              }
            : {}),
          twoFactorPolicy: {
            store: identityPorts.twoFactorPolicyStore,
            readRequirement: readTwoFactorRequirement,
          },
          onCredentialRateLimitError: (error) => {
            log.warn({ err: error }, "machine_credential_rate_limit_unavailable");
          },
          onOperation: (operation, subjectId) => {
            metrics.identityLifecycleOperations.inc({ operation });
            log.info({ operation, subjectId }, "identity_lifecycle_operation");
          },
        }),
      }
    : undefined;
const refreshFamilies = createRefreshTokenFamilyRepository(db, services.oidc.logout);
const app = createAuthApp({
  log,
  issuerHttpOutcomes: metrics.issuerHttpOutcomes,
  operational: {
    db,
    auth,
    nodeEnv: env.NODE_ENV,
    release: env.SENTRY_RELEASE,
    metricsToken: env.METRICS_TOKEN,
    metrics: metrics.registry,
    redis,
    ...(internal ? { internal } : {}),
  },
  oidc: {
    env,
    db,
    sessionStampStore: identityPorts.sessionStampStore,
    readTwoFactorRequirement,
    twoFactorAuthorizeGate,
    redis,
    auth,
    webOrigins,
    retryResponseCrypto: envelope,
    refreshFamilies,
    browserSignIns,
    idTokenRenewal: refreshedIdTokens,
    replay: {
      reserve: async (key, value, ttlSec) =>
        (await redis.set(key, value, "EX", ttlSec, "NX")) === "OK",
      get: (key) => redis.get(key),
      put: async (key, value, ttlSec) => {
        await redis.set(key, value, "EX", ttlSec);
      },
      delete: async (key) => {
        await redis.del(key);
      },
    },
    services,
    identityOperations,
    passkeyGrants,
    socialSubjectPorts: {
      accountLinkReader: identityPorts.accountLinkReader,
      twoFactorPolicyStore: identityPorts.twoFactorPolicyStore,
    },
    emailChange,
    accountDeletion,
    subjectExports,
    emailSender,
    securityNotices,
    durableSecurityEffects,
    phoneVerification,
    authHandler,
    metrics: {
      refreshRotationOutcomes: metrics.refreshRotationOutcomes,
      tokenExchangeOutcomes: metrics.tokenExchangeOutcomes,
    },
  },
});

const server = serve({ fetch: app.fetch, hostname: "0.0.0.0", port: env.PORT }, (info) =>
  log.info({ port: info.port }, "auth service listening"),
);

function shutdown(signal: NodeJS.Signals) {
  log.info({ signal }, "draining auth service");
  const timeout = setTimeout(() => process.exit(1), 10_000);
  timeout.unref();
  server.close((err) => {
    if (err) {
      log.error({ err }, "failed to close auth server");
      process.exit(1);
    }
    void schedules
      .stop()
      .then(() => Promise.allSettled([redis.quit(), closeIdentityDb(db)]))
      .finally(() => {
        clearTimeout(timeout);
        process.exit(0);
      });
  });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
