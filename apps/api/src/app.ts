import { lotNotDeleted } from "@auction/db";
import { lot } from "@auction/db/schema";
import { BROWSER_API_CUSTOM_HEADERS } from "@auction/http-headers";
import { createClientIpPolicy } from "@auction/http-headers/client-ip";
import { issuerJwksUrl } from "@auction/identity-contracts";
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { etag } from "hono/etag";
import type { Container } from "./container.js";
import type { Env } from "./env.js";
import { createBidSsfReplayStore } from "./infrastructure/drizzle-bid-ssf-receiver.js";
import { assertBullBoardProductionSafety, mountBullBoard } from "./lib/bull-board.js";
import { createAppLogger } from "./lib/logger.js";
import { connectionOptionsFromRedisUrl } from "./lib/redis-url.js";
import { buildTrustedWebOrigins } from "./lib/trusted-web-origins.js";
import { createAuditAccessMiddleware } from "./middleware/audit-access.js";
import { mountClientAddressDiagnostic } from "./middleware/client-address-diagnostic.js";
import { createClientIpMiddleware } from "./middleware/client-ip.js";
import { createCollectionWriteRateLimit } from "./middleware/collection-write-rate-limit.js";
import { createLinkActionRateLimit } from "./middleware/link-action-rate-limit.js";
import { createMarketingClientContextMiddleware } from "./middleware/marketing-client-context.js";
import { createMarketingConsentMiddleware } from "./middleware/marketing-consent.js";
import { createMetricsMiddleware, renderMetrics } from "./middleware/metrics.js";
import { createOrganizationCreateRateLimitMiddleware } from "./middleware/organization-rate-limit.js";
import {
  createPendingDeletionGuard,
  mountPendingDeletionGuard,
} from "./middleware/pending-deletion-guard.js";
import { createPublicCacheControlMiddleware } from "./middleware/public-cache-control.js";
import { createRateLimitMiddleware } from "./middleware/rate-limit.js";
import { createRequestIdMiddleware } from "./middleware/request-id.js";
import { createRequireAccountOnboarding } from "./middleware/require-account-onboarding.js";
import { createRequireAuth } from "./middleware/require-auth.js";
import { requirePlatformShell } from "./middleware/require-capability.js";
import { requireSuperAdminStaffRole } from "./middleware/require-staff-role.js";
import { createSecurityHeadersMiddleware } from "./middleware/security-headers.js";
import { createVerifyOriginMiddleware } from "./middleware/verify-origin.js";
import { createAdminConsignmentSavedReplyRoutes } from "./routes/admin-consignment-saved-replies.js";
import { createAdminConsignmentThreadRoutes } from "./routes/admin-consignment-threads.js";
import { createPublicInvitationRoutes } from "./routes/admin-invitations.js";
import { createAdminSaleAnnounceRoutes } from "./routes/admin-sale-announce.js";
import { createAdminRoutes } from "./routes/admin.js";
import { createAdminMyStaffToolsRoutes } from "./routes/admin/staff-access.routes.js";
import { createAlertRoutes } from "./routes/alerts.js";
import { createArtistRoutes } from "./routes/artists.js";
import { createProductAuthRoutes } from "./routes/auth.js";
import { createBidRoutes } from "./routes/bids.js";
import { createCategoryRoutes } from "./routes/categories.js";
import { createEmailRoutes } from "./routes/email.js";
import { createExportRoutes } from "./routes/exports.js";
import { createHomeRoutes } from "./routes/home.js";
import { createInternalCronRoutes } from "./routes/internal-cron.js";
import { createInternalIdentityAuctionsBidderProfileRoutes } from "./routes/internal-identity-auctions-bidder-profile.routes.js";
import { createInternalIdentityDeletionEligibilityRoutes } from "./routes/internal-identity-deletion-eligibility.routes.js";
import { createInternalIdentityEmailRoutes } from "./routes/internal-identity-email.routes.js";
import { createInternalIdentityLaxAuctionsSignInRoutes } from "./routes/internal-identity-lax-auctions-sign-in.routes.js";
import { createInternalIdentitySubjectExportRoutes } from "./routes/internal-identity-subject-export.routes.js";
import { createInternalIdentitySubjectUsageRoutes } from "./routes/internal-identity-subject-usage.routes.js";
import { createInternalInventoryRoutes } from "./routes/internal-inventory.routes.js";
import { createKycRoutes } from "./routes/kyc.js";
import { createActingContextUserRoutes, createLegalEntityRoutes } from "./routes/legal-entities.js";
import { createLegalEntityBiddingLimitRoutes } from "./routes/legal-entity-bidding-limits.js";
import { createLegalEntityBuyerAgentRoutes } from "./routes/legal-entity-buyer-agents.js";
import { createLegalEntityMemberRoutes } from "./routes/legal-entity-members.js";
import { createLotDocumentRoutes } from "./routes/lot-documents.js";
import { createLotRoutes } from "./routes/lots.js";
import { createMarketingEnquiryRoutes } from "./routes/marketing-enquiries.js";
import { createMarketingRoutes } from "./routes/marketing.js";
import { createNewsletterRoutes } from "./routes/newsletter.js";
import { createOnsiteEventRoutes } from "./routes/onsite-events.js";
import { createOrganisationAccessRequestRoutes } from "./routes/organisation-access-requests.js";
import { createOrganisationBuyingRoutes } from "./routes/organisation-buying.js";
import { createOrganisationCollectionVisitRoutes } from "./routes/organisation-collection-visits.js";
import { createOrganisationHomeRoutes } from "./routes/organisation-home.js";
import { createOrganisationMembershipRoutes } from "./routes/organisation-membership.js";
import { createOrganisationReofferRoutes } from "./routes/organisation-reoffers.js";
import { createOrganisationSecurityRoutes } from "./routes/organisation-security.js";
import { createOrganisationSellingRoutes } from "./routes/organisation-selling.js";
import { createOrganisationTeamRoutes } from "./routes/organisation-team.js";
import { createOrganisationWorkspaceRoutes } from "./routes/organisation-workspace.js";
import { createOrganizationRoutes } from "./routes/organizations.js";
import { createPageCoverRoutes } from "./routes/page-covers.js";
import { createPaymentRoutes } from "./routes/payments.js";
import { createLegalEntityPayoutStatementRoutes } from "./routes/payout-statements.js";
import { createAdminPayoutRoutes, createPayoutRoutes } from "./routes/payouts.js";
import { createPressRoutes } from "./routes/press.js";
import { createPrivateSaleDealRoutes } from "./routes/private-sale-deals.js";
import { createQrRoutes } from "./routes/qr.js";
import { createLegacySaleAlertRoutes } from "./routes/sale-alerts-legacy.js";
import { createSaleDocumentRoutes } from "./routes/sale-documents.js";
import { createSaleroomDisplayRoutes } from "./routes/saleroom-display.js";
import { createSaleRoutes } from "./routes/sales.js";
import { createAdminSellerProceedsRoutes } from "./routes/seller-proceeds.js";
import { createServerTimeRoutes } from "./routes/server-time.js";
import { createBidSsfEventsRoute } from "./routes/ssf-events.js";
import { createStripeConnectRoutes } from "./routes/stripe-connect.js";
import { createSubmissionDocumentRoutes } from "./routes/submission-documents.js";
import { createSubmissionRoutes } from "./routes/submissions.js";
import { createTelephoneBookingRoutes } from "./routes/telephone-bookings/index.js";
import { createUploadRoutes } from "./routes/uploads.js";
import { createUserRoutes } from "./routes/users.js";
import { createVenueRoutes } from "./routes/venues.js";
import { createWebhookRoutes } from "./routes/webhooks/index.js";
import { createStripeWebhookRoutes } from "./routes/webhooks/stripe.js";
import { createVeriffWebhookRoutes } from "./routes/webhooks/veriff.js";
import { registerZohoNoticeRateLimits } from "./routes/webhooks/zoho.js";
import { createXeroWebhookRoutes } from "./routes/xero-webhook.js";
import { createZohoBooksWebhookRoutes } from "./routes/zoho-books-webhook.js";
import type { IAuthenticator } from "./services/interfaces/authenticator.js";

/** Browser CORS allowlist — sourced from `@auction/http-headers`. */
export const BROWSER_CORS_ALLOW_HEADERS = BROWSER_API_CUSTOM_HEADERS;

export function createApp(container: Container, env: Env, authenticator: IAuthenticator) {
  const webOrigins = buildTrustedWebOrigins({
    webOrigin: env.WEB_ORIGIN,
    webOrigins: env.WEB_ORIGINS,
    additionalOrigins: env.SSR_TRUSTED_ORIGINS,
  });
  const app = new Hono();
  app.onError((err, c) => container.httpErrorHandler.handle(err, c));
  const appLogger = createAppLogger(env);
  const requireAuth = createRequireAuth(authenticator, {
    isSuspended: (id) => container.userSuspensionChecker.isSuspended(id),
  });

  /** Process is listening; no DB/Redis (used by container health checks during boot). */
  app.get("/health/live", (c) => c.json({ status: "ok" }));

  app.get("/health/email", (c) =>
    c.json({
      provider: env.EMAIL_PROVIDER === "postmark" ? "postmark" : "console",
    }),
  );

  app.use("*", createRequestIdMiddleware());
  app.use("*", createSecurityHeadersMiddleware());
  app.use("*", createMetricsMiddleware());
  app.route(
    "/ssf/events",
    createBidSsfEventsRoute({
      replayStore: createBidSsfReplayStore(container.db),
      issuer: env.OIDC_ISSUER_URL,
      jwksUrl: issuerJwksUrl(env.OIDC_INTERNAL_BASE_URL ?? env.OIDC_ISSUER_URL),
      publish: (channel, message) => container.redis.publish(channel, message),
    }),
  );
  app.use(
    "*",
    createClientIpMiddleware({
      trustedProxyCidrs: env.API_TRUSTED_PROXY_CIDRS,
      trustedCloudflareProxyCidrs: env.API_TRUSTED_CLOUDFLARE_PROXY_CIDRS,
      serverClientIpToken: env.API_SSR_CLIENT_IP_TOKEN,
    }),
  );
  if (env.CLIENT_ADDRESS_DIAGNOSTIC_TOKEN) {
    mountClientAddressDiagnostic(app, {
      token: env.CLIENT_ADDRESS_DIAGNOSTIC_TOKEN,
      serverClientIpToken: env.API_SSR_CLIENT_IP_TOKEN,
      policy: createClientIpPolicy({
        trustedProxyCidrs: env.API_TRUSTED_PROXY_CIDRS,
        trustedCloudflareProxyCidrs: env.API_TRUSTED_CLOUDFLARE_PROXY_CIDRS,
      }),
      log: appLogger,
    });
  }
  app.use("*", createMarketingConsentMiddleware());
  app.use("*", createMarketingClientContextMiddleware());
  app.use(
    "*",
    cors({
      origin: webOrigins,
      allowHeaders: [...BROWSER_CORS_ALLOW_HEADERS],
      exposeHeaders: ["Content-Length"],
      maxAge: 600,
      credentials: true,
    }),
  );
  app.use("*", createVerifyOriginMiddleware(webOrigins, env.VERIFY_ORIGIN));

  app.use("/auth/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
    c.header("Pragma", "no-cache");
  });

  app.use("/lots/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/display/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/home/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/sales/*", createRateLimitMiddleware(container.rateLimitStore));
  const publicCatalogueCache = createPublicCacheControlMiddleware({
    sMaxAge: 30,
    staleWhileRevalidate: 60,
  });
  app.use("/lots", etag(), compress(), publicCatalogueCache);
  app.use("/lots/*", etag(), compress(), publicCatalogueCache);
  app.use("/sales", etag(), compress(), publicCatalogueCache);
  app.use("/sales/*", etag(), compress(), publicCatalogueCache);
  app.use("/press", etag(), compress(), publicCatalogueCache);
  app.use("/press/*", etag(), compress(), publicCatalogueCache);
  app.use("/home/*", etag(), compress(), publicCatalogueCache);
  app.use("/bids/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/users/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/auth/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use(
    "/sale-alerts/*",
    createRateLimitMiddleware(container.rateLimitStore, { maxRequests: 20 }),
  );
  // Unsubscribe and alert-stop links are public and token-only: page views count per address, a
  // mail app's one-click POSTs per link.
  const linkActionLimit = createLinkActionRateLimit(container.rateLimitStore);
  app.use("/email/*", linkActionLimit);
  const alertsLimit = createRateLimitMiddleware(container.rateLimitStore, { maxRequests: 20 });
  app.use("/alerts/*", (c, next) =>
    c.req.path === "/alerts/stop" ? linkActionLimit(c, next) : alertsLimit(c, next),
  );
  app.use("/payments/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/q/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/categories/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/venues/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/submissions/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/uploads/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/admin/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/legal-entities/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/kyc/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/organizations/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/artists/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/events/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/stripe-connect/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/payouts/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/webhooks/postmark", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/webhooks/postmark/*", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/webhooks/xero", createRateLimitMiddleware(container.rateLimitStore));
  app.use("/webhooks/xero/*", createRateLimitMiddleware(container.rateLimitStore));
  registerZohoNoticeRateLimits(app, container.rateLimitStore, {
    maxRequests: env.ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE,
  });
  mountPendingDeletionGuard(
    app,
    createPendingDeletionGuard({ authenticator, reader: container.pendingDeletionReader }),
  );

  app.get("/health/ready", async (c) => {
    try {
      await container.db.execute(sql`select 1`);
      await container.redis.ping();
      return c.json({
        status: "ok",
        database: "ok",
        redis: "ok",
        release: process.env.SENTRY_RELEASE ?? "unknown",
      });
    } catch (e) {
      appLogger.error({ err: String(e) }, "health_check_failed");
      return c.json({ status: "degraded", release: process.env.SENTRY_RELEASE ?? "unknown" }, 503);
    }
  });

  /** Backwards-compatible readiness alias for older deploy health checks. */
  app.get("/health", (c) => c.redirect("/health/ready", 307));

  app.get("/system/health/upload-validation", async (c) => {
    try {
      const workers = await container.uploadValidationQueue.getWorkers();
      const count = workers.length;
      return c.json({ ok: count > 0, workers: count });
    } catch {
      return c.json({ ok: false, workers: 0 });
    }
  });

  app.get("/metrics", requireAuth, requirePlatformShell, async (c) => {
    const [activeRow] = await container.db
      .select({ n: sql<number>`count(*)::int` })
      .from(lot)
      .where(and(eq(lot.status, "active"), lotNotDeleted()));
    const activeLots = activeRow?.n ?? 0;
    return c.text(`${await renderMetrics()}auction_api_active_lots ${activeLots}\n`, 200, {
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
    });
  });

  const requireAccountOnboarding = createRequireAccountOnboarding(container.accountOnboardingGate);

  const routed = app
    .route("/internal/jobs", createInternalCronRoutes(container, env))
    .route("/internal/identity", createInternalIdentityEmailRoutes(container, env))
    .route("/internal/identity", createInternalIdentitySubjectUsageRoutes(container, env))
    .route("/internal/identity", createInternalIdentityDeletionEligibilityRoutes(container, env))
    .route("/internal/identity", createInternalIdentityAuctionsBidderProfileRoutes(container, env))
    .route("/internal/identity", createInternalIdentityLaxAuctionsSignInRoutes(container, env))
    .route("/internal/identity", createInternalIdentitySubjectExportRoutes(container, env))
    .route("/internal/inventory", createInternalInventoryRoutes(container, env))
    .route("/invitations", createPublicInvitationRoutes(container.admin.invitations))
    .route("/lots", createLotRoutes(container, authenticator, requireAccountOnboarding))
    .route("/lots", createLotDocumentRoutes(container, authenticator))
    .route("/events", createOnsiteEventRoutes(container))
    .route("/", createTelephoneBookingRoutes(container, authenticator))
    .route("/sales", createSaleRoutes(container, authenticator, requireAccountOnboarding))
    .route("/press", createPressRoutes(container, authenticator))
    .route("/home", createHomeRoutes({ cover: container.admin.saleCover }))
    .route("/page-covers", createPageCoverRoutes({ covers: container.admin.pageCovers }))
    .route("/", createSaleroomDisplayRoutes(container))
    .route("/sales", createSaleDocumentRoutes(container, authenticator))
    .route("/bids", createBidRoutes(container, authenticator, requireAccountOnboarding))
    .route(
      "/users",
      createUserRoutes(container, authenticator, container.portfolioReadAuthenticator),
    )
    .route("/users", createActingContextUserRoutes(container, authenticator))
    .route("/legal-entities", createLegalEntityPayoutStatementRoutes(container, authenticator))
    .route("/legal-entities", createLegalEntityMemberRoutes(container, authenticator))
    .route("/legal-entities", createLegalEntityBuyerAgentRoutes(container, authenticator))
    .route("/legal-entities", createLegalEntityBiddingLimitRoutes(container, authenticator))
    .route("/legal-entities", createOrganisationMembershipRoutes(container, authenticator))
    .route("/legal-entities", createOrganisationHomeRoutes(container, authenticator))
    .route(
      "/legal-entities",
      createOrganisationBuyingRoutes(container, authenticator, requireAccountOnboarding),
    )
    .route(
      "/legal-entities",
      createOrganisationCollectionVisitRoutes(
        container,
        authenticator,
        requireAccountOnboarding,
        createCollectionWriteRateLimit(container.rateLimitStore),
      ),
    )
    .route("/legal-entities", createOrganisationSellingRoutes(container, authenticator))
    .route("/legal-entities", createOrganisationReofferRoutes(container, authenticator))
    .route("/legal-entities", createOrganisationAccessRequestRoutes(container, authenticator))
    .route("/legal-entities", createOrganisationWorkspaceRoutes(container, authenticator))
    .route("/legal-entities", createOrganisationTeamRoutes(container, authenticator))
    .route("/legal-entities", createOrganisationSecurityRoutes(container, authenticator))
    .route("/legal-entities", createLegalEntityRoutes(container, authenticator))
    .route("/kyc", createKycRoutes(container, authenticator))
    .route(
      "/organizations",
      createOrganizationRoutes(
        container,
        authenticator,
        createOrganizationCreateRateLimitMiddleware(container.redis),
        requireAccountOnboarding,
      ),
    )
    .route("/artists", createArtistRoutes(container, authenticator))
    .route("/stripe-connect", createStripeConnectRoutes(container, authenticator))
    .route("/payouts", createPayoutRoutes(container, authenticator))
    .route("/private-sales", createPrivateSaleDealRoutes(container, authenticator))
    .route("/admin/payouts", createAdminPayoutRoutes(container, authenticator))
    .route("/admin/seller-proceeds", createAdminSellerProceedsRoutes(container, authenticator))
    .route("/webhooks/stripe", createStripeWebhookRoutes(container))
    .route("/webhooks/veriff", createVeriffWebhookRoutes(container))
    .route("/email", createEmailRoutes(container))
    .route("/newsletter", createNewsletterRoutes(container))
    .route("/alerts", createAlertRoutes(container, authenticator))
    .route("/sale-alerts", createLegacySaleAlertRoutes(container))
    .route("/admin/sales", createAdminSaleAnnounceRoutes(container, authenticator))
    .route("/contact-enquiries", createMarketingEnquiryRoutes(container, authenticator))
    .route("/auth", createProductAuthRoutes(container))
    .route("/categories", createCategoryRoutes(container))
    .route("/time", createServerTimeRoutes({ rateLimitStore: container.rateLimitStore }))
    .route("/venues", createVenueRoutes(container, authenticator))
    .route("/q", createQrRoutes(container))
    .route("/payments", createPaymentRoutes(container, authenticator, requireAccountOnboarding))
    .route("/marketing", createMarketingRoutes(container, authenticator))
    .route(
      "/submissions",
      createSubmissionRoutes(container, authenticator, requireAccountOnboarding),
    )
    .route("/submissions", createSubmissionDocumentRoutes(container, authenticator))
    .route(
      "/admin/consignment-threads",
      createAdminConsignmentThreadRoutes(container, authenticator),
    )
    .route(
      "/admin/consignment-saved-replies",
      createAdminConsignmentSavedReplyRoutes(container, authenticator),
    )
    .route("/uploads", createUploadRoutes(container, authenticator))
    .route("/exports", createExportRoutes(container, authenticator))
    .route("/admin/staff/my-tools", createAdminMyStaffToolsRoutes(container, authenticator))
    .route("/admin", createAdminRoutes(container, authenticator))
    .route("/webhooks", createWebhookRoutes(container))
    .route("/webhooks", createXeroWebhookRoutes(container))
    .route(
      "/webhooks",
      createZohoBooksWebhookRoutes(container, { rateLimitStore: container.rateLimitStore }),
    );

  assertBullBoardProductionSafety(env);
  mountBullBoard(app, connectionOptionsFromRedisUrl(env.REDIS_URL), env, {
    requireAuth,
    requirePlatformShell,
    requireSuperAdminStaffRole,
    auditAccess: createAuditAccessMiddleware(appLogger),
  });

  return routed;
}

export type AppType = ReturnType<typeof createApp>;
