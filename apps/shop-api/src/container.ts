import { randomUUID } from "node:crypto";
import type { AlertRetentionStore } from "@auction/alerts";
import type { MoneyPauseReader } from "@auction/artwork-register-contracts";
import { ArtworkOfferLock } from "@auction/artwork-register-contracts";
import { type Database, closeDb, createDb } from "@auction/db";
import { issuerJwksUrl } from "@auction/identity-contracts";
import { SharpCoverImageAnalyser } from "@auction/image-processing";
import { createRedisClient } from "@auction/observability/redis-client";
import {
  DrizzleArtworkRegisterQueueReader,
  DrizzleArtworkRegisterRepository,
  DrizzleCodeRegistryStore,
  DrizzleConsignorAgreementStore,
  DrizzleLotNumberReader,
  DrizzleShopDeliveryReader,
  DrizzleSoldAttentionStore,
  DrizzleStockLocationStore,
  DrizzleUnappliedMoneyReader,
  DrizzleZohoArtworkSyncStore,
  DrizzleZohoCatalogueSyncStore,
  DrizzleZohoDriftReader,
  DrizzleZohoListingRunStore,
  DrizzleZohoMirrorLedgerReader,
  DrizzleZohoOutboundQueueReader,
  DrizzleZohoSyncHealthStore,
  createAccountingRepositories,
  createShopAlertRetentionStore,
  registerRowToEntry,
} from "@auction/persistence/repositories";
import { sql } from "drizzle-orm";
import type { AdminRoutesDeps } from "./admin-route-deps.js";
import { MoveAgreementService } from "./application/admin/move-agreement.service.js";
import { OriginalMoveService } from "./application/admin/original-move.service.js";
import { ReopenArtListingService } from "./application/admin/reopen-art-listing.service.js";
import { createAlertingPortalFavorites } from "./application/alerts/alerting-portal-favorites.js";
import type { ArtistApplicantService } from "./application/artist-applications/artist-applicant.service.js";
import { createArtworkConsignorService } from "./application/artwork-register/artwork-consignor.service.js";
import { ArtworkRegisterReviewService } from "./application/artwork-register/artwork-register-review.service.js";
import {
  ArtworkZohoLinkService,
  withZohoLinks,
} from "./application/artwork-register/artwork-zoho-link.service.js";
import { CatalogueChangeService } from "./application/artwork-register/catalogue-change.service.js";
import { createCodeRegistryService } from "./application/artwork-register/code-registry.service.js";
import { createConsignorAgreementService } from "./application/artwork-register/consignor-agreement.service.js";
import { OfferOnLaxArtService } from "./application/artwork-register/offer-on-lax-art.service.js";
import { RestrictedMaterialClearanceService } from "./application/artwork-register/restricted-material-clearance.service.js";
import { SoldAttentionReviewService } from "./application/artwork-register/sold-attention-review.service.js";
import { createStockLocationService } from "./application/artwork-register/stock-location.service.js";
import { ZohoLinkService } from "./application/artwork-register/zoho-link.service.js";
import { ZohoSyncHealthService } from "./application/artwork-register/zoho-sync-health.service.js";
import { createShopDeletionEligibilityService } from "./application/deletion-eligibility.service.js";
import { createDeliveryQuoteStaffService } from "./application/delivery-quote-staff/delivery-quote-staff.service.js";
import { createDeliveryRegionsService } from "./application/delivery-regions/delivery-regions.service.js";
import { createEditionRunServices } from "./application/edition-runs/edition-run-services.js";
import { createZohoPrintCatalogueService } from "./application/edition-runs/zoho-print-catalogue.service.js";
import { createEditorialLinksService } from "./application/editorial-links.service.js";
import { createEnquiryInboxService } from "./application/enquiry-inbox.service.js";
import {
  createEditionAlertRateLimiter,
  createEnquiryRateLimiter,
  createReleaseAlertRateLimiter,
} from "./application/enquiry-rate-limit.js";
import { createEditionFramingService } from "./application/framing/edition-framing.service.js";
import { createFramingService } from "./application/framing/framing.service.js";
import { GuestErasureService } from "./application/guest-erasure/guest-erasure.service.js";
import { createAccountEmailAlertHandlers } from "./application/handlers/account-email-alerts.handler.js";
import { createCountArtworkFacetsHandler } from "./application/handlers/count-artwork-facets.handler.js";
import { createEditionAlertHandlers } from "./application/handlers/edition-alerts.handler.js";
import { createGetArtworkInterestHandler } from "./application/handlers/get-artwork-interest.handler.js";
import { createGetPublicArtistHandler } from "./application/handlers/get-public-artist.handler.js";
import { createGetPublicArtworkHandler } from "./application/handlers/get-public-artwork.handler.js";
import { createGetPublicCategoryHandler } from "./application/handlers/get-public-category.handler.js";
import { createGetPublicMerchandiseProductHandler } from "./application/handlers/get-public-merchandise-product.handler.js";
import { createImportArtworkHandler } from "./application/handlers/import-artwork.handler.js";
import { createListArtworkObjectTypeFacetsHandler } from "./application/handlers/list-artwork-object-type-facets.handler.js";
import { createListPublicArtistsHandler } from "./application/handlers/list-public-artists.handler.js";
import { createListPublicArtworksHandler } from "./application/handlers/list-public-artworks.handler.js";
import { createListPublicCategoriesHandler } from "./application/handlers/list-public-categories.handler.js";
import { createListPublicMerchandiseProductsHandler } from "./application/handlers/list-public-merchandise-products.handler.js";
import { createPortalFavoritesHandlers } from "./application/handlers/portal-favorites.handler.js";
import { createRegisterArtworkInterestHandler } from "./application/handlers/register-artwork-interest.handler.js";
import { createShopMediaUploadHandlers } from "./application/handlers/shop-media-upload.handler.js";
import { createHomeCoverService } from "./application/home-cover/home-cover.service.js";
import { createHomeFeaturesService } from "./application/home-features/home-features.service.js";
import { createLaxPortfolioHandlers } from "./application/lax-portfolio/lax-portfolio.handler.js";
import { LeadsService } from "./application/leads/leads.service.js";
import type { ImportArtworkCommand } from "./application/ports/artwork-import.writer.js";
import type { CreateOriginalSaleCommand } from "./application/ports/original-sale.writer.js";
import type {
  GrantSaleAuthorityCommand,
  SaleAuthorityWriter,
} from "./application/ports/sale-authority.writer.js";
import type { ApproveSaleFeeCommand } from "./application/ports/sale-fee.writer.js";
import type { ShopPayeeConnectPort } from "./application/ports/shop-payee-connect.port.js";
import type {
  CreateStockHoldCommand,
  ReleaseStockHoldCommand,
} from "./application/ports/stock-hold.writer.js";
import type { RecordThirdPartySaleCommand } from "./application/ports/third-party-sale.writer.js";
import { createPrintFulfilmentServices } from "./application/print-fulfilment/print-fulfilment-services.js";
import { createProductionTaskService } from "./application/production-task.service.js";
import { createSavedViewService } from "./application/saved-view.service.js";
import { SubjectExportService } from "./application/subject-export/subject-export.service.js";
import { ZohoMirrorStatusService } from "./application/zoho-mirror/zoho-mirror-status.service.js";
import type { CatalogueRoutesDeps } from "./catalogue-route-deps.js";
import type { CommerceRoutesDeps, StripeWebhookDeps } from "./commerce-route-deps.js";
import { createCommerceServices } from "./create-commerce-services.js";
import { resolveStorefrontOrigins } from "./domain/storefront-origins.js";
import type { EditorialRoutesDeps } from "./editorial-route-deps.js";
import type { ShopApiEnv } from "./env.js";
import type { PublicFramingRoutesDeps } from "./framing-route-deps.js";
import type {
  IdentityDeletionRouteDeps,
  IdentitySubjectExportRouteDeps,
} from "./identity-route-deps.js";
import {
  createBooksStatusReader,
  createLaxAdminAccountingQueue,
} from "./infrastructure/accounting/lax-admin-accounting.js";
import { createShopAlertRuntime } from "./infrastructure/alerts/create-shop-alert-runtime.js";
import { ShopAlertSubscriberEraser } from "./infrastructure/alerts/drizzle-shop-alert-subscriber-erasure.js";
import { createArtistApplicationServices } from "./infrastructure/artist-applications/create-artist-application-services.js";
import { createConsignorAgreementFiles } from "./infrastructure/consignor-agreement-files.js";
import { createDrizzleDeliveryQuoteStaffReader } from "./infrastructure/delivery-quote-staff/drizzle-delivery-quote-staff.store.js";
import {
  createDrizzleDeliveryQuoteOrderReleaser,
  createDrizzleDeliveryQuoteStaffUnitOfWork,
} from "./infrastructure/delivery-quote-staff/drizzle-delivery-quote-staff.unit-of-work.js";
import { readDeliveryRegions } from "./infrastructure/delivery-regions/drizzle-delivery-regions.store.js";
import { createDrizzleDeliveryRegionsUnitOfWork } from "./infrastructure/delivery-regions/drizzle-delivery-regions.unit-of-work.js";
import { createDrizzleAdminReadRepository } from "./infrastructure/drizzle-admin-read.repository.js";
import { createDrizzleArtListingLookup } from "./infrastructure/drizzle-art-listing-lookup.js";
import { createDrizzleArtistCatalogueWriter } from "./infrastructure/drizzle-artist-catalogue.writer.js";
import { createDrizzleArtistDirectoryRepository } from "./infrastructure/drizzle-artist-directory.repository.js";
import { createDrizzleArtistSeoWriter } from "./infrastructure/drizzle-artist-seo.repository.js";
import { createDrizzleArtworkCatalogueRepository } from "./infrastructure/drizzle-artwork-catalogue.repository.js";
import { createDrizzleArtworkCatalogueWriter } from "./infrastructure/drizzle-artwork-catalogue.writer.js";
import {
  createDrizzleArtworkConsignorReads,
  createDrizzleArtworkConsignorWritesFor,
} from "./infrastructure/drizzle-artwork-consignor.js";
import { createDrizzleArtworkImportRepository } from "./infrastructure/drizzle-artwork-import.repository.js";
import { createDrizzleArtworkInterestRepository } from "./infrastructure/drizzle-artwork-interest.repository.js";
import { createDrizzleLaxArtCatalogueCopyStore } from "./infrastructure/drizzle-catalogue-copy.js";
import { createDrizzleCategoryCatalogueRepository } from "./infrastructure/drizzle-category-catalogue.repository.js";
import {
  createDrizzleCodeRegistryReads,
  createDrizzleCodeRegistryWritesFor,
} from "./infrastructure/drizzle-code-registry.js";
import {
  createDrizzleConsignorAgreementReads,
  createDrizzleConsignorAgreementWritesFor,
  createDrizzleMoveAgreementReads,
} from "./infrastructure/drizzle-consignor-agreement.js";
import { createDrizzleDeletionEligibilityRepository } from "./infrastructure/drizzle-deletion-eligibility.repository.js";
import { createDrizzleEditionAlertStore } from "./infrastructure/drizzle-edition-alert.store.js";
import { createDrizzleEditorialLinksRepository } from "./infrastructure/drizzle-editorial-links.repository.js";
import { createDrizzleEditorialSearchReader } from "./infrastructure/drizzle-editorial-search.reader.js";
import { createDrizzleEditorialRepository } from "./infrastructure/drizzle-editorial.repository.js";
import { createDrizzleEnquiryInboxRepository } from "./infrastructure/drizzle-enquiry-inbox.repository.js";
import { listFramingDue } from "./infrastructure/drizzle-framing-due.reader.js";
import { createDrizzleHelpRepository } from "./infrastructure/drizzle-help.repository.js";
import {
  createDrizzleLaxArtArtistDirectory,
  createDrizzleLaxArtDraftWriter,
  createDrizzleLaxArtListingReader,
} from "./infrastructure/drizzle-lax-art-offer.js";
import { createDrizzleLeadReader } from "./infrastructure/drizzle-lead.reader.js";
import { createDrizzleMerchandiseCatalogueRepository } from "./infrastructure/drizzle-merchandise-catalogue.repository.js";
import { createDrizzleMerchandiseCatalogueWriter } from "./infrastructure/drizzle-merchandise-catalogue.writer.js";
import { createDrizzleMerchandiseStockWriter } from "./infrastructure/drizzle-merchandise-stock.writer.js";
import { createDrizzleOrderPaymentStateReader } from "./infrastructure/drizzle-order-payment-state.reader.js";
import { createDrizzleOrderProblemReportWriter } from "./infrastructure/drizzle-order-problem-report.writer.js";
import { createDrizzleOriginalMoveReader } from "./infrastructure/drizzle-original-move.reader.js";
import { createDrizzlePortalArtistRepository } from "./infrastructure/drizzle-portal-artist.repository.js";
import { createDrizzlePortalFavoritesRepository } from "./infrastructure/drizzle-portal-favorites.repository.js";
import { createDrizzlePortalOwnershipRepository } from "./infrastructure/drizzle-portal-ownership.repository.js";
import { createDrizzlePortalPortfolioRepository } from "./infrastructure/drizzle-portal-portfolio.repository.js";
import { createDrizzlePortalSalesRepository } from "./infrastructure/drizzle-portal-sales.repository.js";
import { createDrizzlePrintPartyStore } from "./infrastructure/drizzle-print-party.store.js";
import { createDrizzleProductionTaskRepository } from "./infrastructure/drizzle-production-task.repository.js";
import { createDrizzleQcReadyToPack } from "./infrastructure/drizzle-qc-ready-to-pack.js";
import { createDrizzleRegisterOverviewReader } from "./infrastructure/drizzle-register-overview.js";
import { createRestrictedMaterialClearanceTransaction } from "./infrastructure/drizzle-restricted-material-clearance.js";
import { createDrizzleSaleAuthorityWriter } from "./infrastructure/drizzle-sale-authority.writer.js";
import { createDrizzleSavedViewRepository } from "./infrastructure/drizzle-saved-view.repository.js";
import { createDrizzleShopMediaAssetRepository } from "./infrastructure/drizzle-shop-media-asset.repository.js";
import { createDrizzleShopNotificationPublisher } from "./infrastructure/drizzle-shop-notification.publisher.js";
import { createDrizzleShopPayeeConnectAccountRepository } from "./infrastructure/drizzle-shop-payee-connect-account.repository.js";
import { createDrizzleShopPayeeConnectService } from "./infrastructure/drizzle-shop-payee-connect.service.js";
import {
  createDrizzleSaleFeeWriter,
  createDrizzleStockHoldWriter,
  createDrizzleThirdPartySaleWriter,
} from "./infrastructure/drizzle-shop-phase-writers.js";
import { createDrizzleShopReadinessAdapter } from "./infrastructure/drizzle-shop-readiness.adapter.js";
import { createDrizzleShopStaffMemberReader } from "./infrastructure/drizzle-shop-staff-member.reader.js";
import { createDrizzleShopUnitOfWork } from "./infrastructure/drizzle-shop-transaction-effects.js";
import { createDrizzleStaffNameReader } from "./infrastructure/drizzle-staff-name.reader.js";
import {
  createDrizzleStockLocationReads,
  createDrizzleStockLocationWritesFor,
} from "./infrastructure/drizzle-stock-location.js";
import { createDrizzleStorefrontCurationWriter } from "./infrastructure/drizzle-storefront-curation.repository.js";
import {
  createDrizzleZohoLinkListingReader,
  createDrizzleZohoLinkRecordReader,
  createDrizzleZohoLinkSettings,
  createDrizzleZohoLinkWriter,
} from "./infrastructure/drizzle-zoho-link.js";
import { createDrizzleEditionRunUnitOfWork } from "./infrastructure/edition-runs/drizzle-edition-run.unit-of-work.js";
import { createDrizzleZohoPrintCatalogueUnitOfWork } from "./infrastructure/edition-runs/drizzle-zoho-print-listing.store.js";
import { createEnquiryFollowUp } from "./infrastructure/enquiry-follow-up.js";
import { createDrizzleEditionFramingReader } from "./infrastructure/framing/drizzle-edition-framing.store.js";
import { createDrizzleEditionFramingUnitOfWork } from "./infrastructure/framing/drizzle-edition-framing.unit-of-work.js";
import { createDrizzleFramingListReader } from "./infrastructure/framing/drizzle-framing.store.js";
import { createDrizzleFramingUnitOfWork } from "./infrastructure/framing/drizzle-framing.unit-of-work.js";
import { createGallerySaleCommands } from "./infrastructure/gallery/gallery-sale-commands.js";
import { grantShopStaffRole } from "./infrastructure/grant-staff-role.js";
import { createDrizzleGuestErasureStore } from "./infrastructure/guest-checkout/drizzle-guest-erasure.store.js";
import { createAdjustMerchandiseStockHandler } from "./infrastructure/handlers/admin/adjust-merchandise-stock.handler.js";
import { createAdvanceReturnHandler } from "./infrastructure/handlers/admin/advance-return.handler.js";
import { createCancelAfterPossessionHandler } from "./infrastructure/handlers/admin/cancel-after-possession.handler.js";
import { createCreateMerchandiseProductHandler } from "./infrastructure/handlers/admin/create-merchandise-product.handler.js";
import { createCreateProductionTaskHandler } from "./infrastructure/handlers/admin/create-production-task.handler.js";
import { createCreateStockHoldHandler } from "./infrastructure/handlers/admin/create-stock-hold.handler.js";
import {
  createLinkArtistIdentityHandler,
  createUnlinkArtistIdentityHandler,
} from "./infrastructure/handlers/admin/link-artist-identity.handler.js";
import { createMarkPayoutPaidHandler } from "./infrastructure/handlers/admin/mark-payout-paid.handler.js";
import { createMarkRefundReplacedHandler } from "./infrastructure/handlers/admin/mark-refund-replaced.handler.js";
import { createMarkRefundSettledOutsideHandler } from "./infrastructure/handlers/admin/mark-refund-settled-outside.handler.js";
import { createRecordPossessionHandler } from "./infrastructure/handlers/admin/record-possession.handler.js";
import { createRejectSaleAuthorityRequestHandler } from "./infrastructure/handlers/admin/reject-sale-authority-request.handler.js";
import { createRequestRefundHandler } from "./infrastructure/handlers/admin/request-refund.handler.js";
import { createRetryCheckoutCleanupHandler } from "./infrastructure/handlers/admin/retry-checkout-cleanup.handler.js";
import { createRetryRefundHandler } from "./infrastructure/handlers/admin/retry-refund.handler.js";
import { createReviewPayoutRefundHandler } from "./infrastructure/handlers/admin/review-payout-refund.handler.js";
import { createUpdateFramingTaskHandler } from "./infrastructure/handlers/admin/update-framing-task.handler.js";
import { createUpdateFulfilmentHandler } from "./infrastructure/handlers/admin/update-fulfilment.handler.js";
import { createSyncConnectAccountHandler } from "./infrastructure/handlers/webhooks/sync-connect-account.handler.js";
import { createDrizzleHomeCoverPictures } from "./infrastructure/home-cover/drizzle-home-cover.pictures.js";
import { readHomeCover } from "./infrastructure/home-cover/drizzle-home-cover.store.js";
import { createDrizzleHomeCoverUnitOfWork } from "./infrastructure/home-cover/drizzle-home-cover.unit-of-work.js";
import { createDrizzleHomeFeatureListReader } from "./infrastructure/home-features/drizzle-home-feature.reader.js";
import { createDrizzleHomeFeaturesUnitOfWork } from "./infrastructure/home-features/drizzle-home-features.unit-of-work.js";
import {
  createHttpArtCacheInvalidator,
  noopArtCacheInvalidator,
} from "./infrastructure/http-art-cache-invalidator.js";
import { createHttpAuctionOfferGateway } from "./infrastructure/http-auction-offer.gateway.js";
import {
  createHttpShopCacheInvalidator,
  noopShopCacheInvalidator,
} from "./infrastructure/http-shop-cache-invalidator.js";
import { idempotentAdminCommand } from "./infrastructure/idempotent-admin-command.js";
import { createInMemoryFixedWindowCounter } from "./infrastructure/in-memory-fixed-window-counter.js";
import { createDrizzleOriginalSaleWriter } from "./infrastructure/phase/drizzle-original-sale.writer.js";
import {
  createDrizzlePickListReader,
  createDrizzlePrintFulfilmentUnitOfWork,
} from "./infrastructure/print-fulfilment/drizzle-print-fulfilment.unit-of-work.js";
import { createRedisFixedWindowCounter } from "./infrastructure/redis-fixed-window-counter.js";
import {
  type RefundReviewBackfillResult,
  runRefundReviewBackfill,
} from "./infrastructure/refund-review-backfill.js";
import { createRegisterOriginalOffers } from "./infrastructure/register-original-offers.js";
import { readShopCustomerContact } from "./infrastructure/resolve-shop-user-email.js";
import { seedAcceptancePortalFixtures } from "./infrastructure/seed/acceptance-portal-seed.js";
import { seedShopFoundationCatalogue } from "./infrastructure/seed/catalogue-seed.js";
import { seedShopStorefrontCuration } from "./infrastructure/seed/storefront-curation-seed.js";
import { createSharpImageProbe } from "./infrastructure/sharp-image-probe.js";
import { insertShopAdminAudit } from "./infrastructure/shop-admin-audit.js";
import { loadShopCancellationPolicy } from "./infrastructure/shop-cancellation-policy.js";
import { resolveShopDocumentStorageConfig } from "./infrastructure/shop-document-storage-config.js";
import { createShopFeatureFlagsReader } from "./infrastructure/shop-feature-flags-env.js";
import { resolveShopMediaStorage } from "./infrastructure/shop-media-storage.js";
import type { UnappliedMoneyLookup } from "./infrastructure/shop-unapplied-payment.js";
import { loadShopVatPolicy } from "./infrastructure/shop-vat-policy.js";
import { assertShopVatPolicyWhenPayoutsEnabled } from "./infrastructure/shop-vat-policy.js";
import { createStripePaymentRefundGateway } from "./infrastructure/stripe-payment-refund.gateway.js";
import { createStripeShopConnectGateway } from "./infrastructure/stripe-shop-connect.gateway.js";
import { createStripeShopInvoiceGateway } from "./infrastructure/stripe-shop-invoice.gateway.js";
import { constructStripeWebhookEvent } from "./infrastructure/stripe-webhook-verifier.js";
import { createShopSubjectExportRegistry } from "./infrastructure/subject-export/create-shop-subject-export-categories.js";
import {
  SubjectExportFileSigner,
  unconfiguredSubjectExportStorage,
} from "./infrastructure/subject-export/subject-export-file-signer.js";
import type { InterestRoutesDeps } from "./interest-route-deps.js";
import type { InventoryRouteDeps } from "./inventory-route-deps.js";
import type { MerchandiseRoutesDeps } from "./merchandise-route-deps.js";
import type { PortalRoutesDeps } from "./portal-route-deps.js";
import {
  createAdminHomeCoverPort,
  createPublicHomeCoverReader,
} from "./presenters/home-cover.presenter.js";
import { resolveShopMediaPublicUrl } from "./presenters/resolve-shop-media-url.js";
import type { EnquiryIdentityDirectory } from "./routes/v1/enquiry-admission.js";
import type { StripeConnectWebhookDeps } from "./routes/webhooks/stripe-connect.routes.js";

export type ShopApiAppDeps = {
  env: ShopApiEnv;
  health: {
    checkConnectivity(): Promise<void>;
    checkCatalogueSchema(): Promise<void>;
  };
  catalogue: CatalogueRoutesDeps;
  merchandise: MerchandiseRoutesDeps;
  /** What a buyer can choose for framing on an edition. */
  framing: PublicFramingRoutesDeps;
  interest: InterestRoutesDeps;
  /** The signed-in artist's own application to join the gallery. */
  artistApplicant: ArtistApplicantService;
  commerce: CommerceRoutesDeps;
  stripeWebhook: StripeWebhookDeps;
  auth: {
    jwksUrl: string;
    issuer: string;
    bffToken?: string | undefined;
  };
  admin: AdminRoutesDeps;
  portal: PortalRoutesDeps;
  identityDeletion: IdentityDeletionRouteDeps;
  inventory: InventoryRouteDeps;
  identitySubjectExport: IdentitySubjectExportRouteDeps;
  payeeConnect: ShopPayeeConnectPort;
  stripeConnectWebhook: StripeConnectWebhookDeps;
  staffReader: AdminRoutesDeps["staffReader"];
  editorial: EditorialRoutesDeps | null;
};

export type ShopApiContainer = {
  db: Database;
  /** Prunes stale alert sign-ups and old alert logs; run by the scheduler. */
  alertRetention: AlertRetentionStore;
  /** The finance task store, shared with the scheduler's checkout sweep. */
  unappliedMoney: UnappliedMoneyLookup;
  /** The money pause, shared with the scheduler's sweep of payment pages for paused artworks. */
  moneyPause: MoneyPauseReader;
  app: ShopApiAppDeps;
  importArtwork: ReturnType<typeof createImportArtworkHandler>;
  grantStaffRole(input: {
    subject: string;
    role: import("@auction/shop-domain").ShopStaffRole;
    operatorSubjectId: string;
  }): Promise<void>;
  grantSaleAuthority: SaleAuthorityWriter["grantSaleAuthority"];
  seedCatalogue(): Promise<void>;
  seedAcceptancePortal(identitySubjectId: string, displayName?: string): Promise<void>;
  reportPhase2BackfillDryRun(): Promise<unknown[]>;
  backfillRefundReview(input: {
    apply: boolean;
    operatorSubjectId: string;
  }): Promise<RefundReviewBackfillResult>;
  queueFinanceOpsAlert(input: {
    idempotencyKey: string;
    action: string;
    orderId: string;
    detail: string;
    operator: string;
    reason: string;
    host: string;
  }): Promise<void>;
  close(): Promise<void>;
};

const withoutTrailingSlash = (url: string) => url.replace(/\/+$/, "");

/** Where a picture's unreadable main colour is reported; the picture is stored without it. */
const logColourMiss = (err: unknown) =>
  console.warn("picture main colour could not be read; stored without it", { err });

export function createShopApiContainer(env: ShopApiEnv): ShopApiContainer {
  assertShopVatPolicyWhenPayoutsEnabled(env);
  const db: Database = createDb(env.DATABASE_URL_SHOP);
  const notifications = createDrizzleShopNotificationPublisher();
  const enquiryFollowUp = createEnquiryFollowUp({
    notifications,
    domainEventMode: env.DOMAIN_EVENT_PUBLISH_VALIDATE,
  });
  const shopMediaStorage = resolveShopMediaStorage(env);
  const resolveMediaUrl = (value: string | null | undefined) =>
    resolveShopMediaPublicUrl(shopMediaStorage?.storage ?? null, value);
  const catalogueReader = createDrizzleArtworkCatalogueRepository(db, { resolveMediaUrl });
  const categoryReader = createDrizzleCategoryCatalogueRepository(db);
  const merchandiseReader = createDrizzleMerchandiseCatalogueRepository(db);
  const artistReader = createDrizzleArtistDirectoryRepository(db, { resolveMediaUrl });
  const originalOffers = createRegisterOriginalOffers(
    (session) => new ArtworkOfferLock(new DrizzleArtworkRegisterRepository(session)),
    {
      blockUnlinked: (session) => createDrizzleZohoLinkSettings(session).blockUnlinkedPublish(),
    },
  );
  const artworkImportWriter = createDrizzleArtworkImportRepository(
    db,
    env.DOMAIN_EVENT_PUBLISH_VALIDATE,
    originalOffers,
  );
  const importArtwork = createImportArtworkHandler(artworkImportWriter);
  const rateLimitRedis = env.REDIS_URL
    ? createRedisClient(env.REDIS_URL, { enableOfflineQueue: false, maxRetriesPerRequest: 1 })
    : null;
  const rateLimitCounter = rateLimitRedis
    ? createRedisFixedWindowCounter(rateLimitRedis)
    : createInMemoryFixedWindowCounter();
  const unappliedMoney = new DrizzleUnappliedMoneyReader(db);
  const soldAttentionStore = new DrizzleSoldAttentionStore(db);
  const { commerce, stripeWebhook } = createCommerceServices(db, env, {
    rateLimitCounter,
    originalOffers,
    unappliedMoney,
    moneyPause: soldAttentionStore,
    // The same bucket the worker keeps LAX's copies of Books invoices in (under accounting/).
    invoiceCopies: shopMediaStorage?.storage ?? null,
  });
  const readiness = createDrizzleShopReadinessAdapter(db);
  const storefrontOrigins = resolveStorefrontOrigins({
    shopStorefrontUrl: env.SHOP_STOREFRONT_URL,
    laxArtPublicUrl: env.LAX_ART_PUBLIC_URL,
  });
  const artworkInterestWriter = createDrizzleArtworkInterestRepository(db, {
    notifications,
    followUp: enquiryFollowUp,
    storefrontOrigins,
    domainEventMode: env.DOMAIN_EVENT_PUBLISH_VALIDATE,
    ...(env.SHOP_ENQUIRY_NOTIFICATION_EMAIL
      ? { enquiryOpsEmail: env.SHOP_ENQUIRY_NOTIFICATION_EMAIL }
      : {}),
  });
  const enquiryRateLimiter = createEnquiryRateLimiter(rateLimitCounter);
  const enquiryIdentities: EnquiryIdentityDirectory = {
    identityOf: async (subject) => {
      const contact = await readShopCustomerContact(db, subject);
      return contact.email ? { name: contact.name, email: contact.email } : null;
    },
  };
  const editionAlertRateLimiter = createEditionAlertRateLimiter(rateLimitCounter);
  const releaseAlertRateLimiter = createReleaseAlertRateLimiter(rateLimitCounter);
  const shopAlerts = createShopAlertRuntime({
    db,
    env,
    origins: storefrontOrigins,
    resolveMediaUrl,
    log: {
      info: (fields, message) => console.info(message, fields),
      warn: (fields, message) => console.warn(message, fields),
    },
  });
  const releaseAlerts = shopAlerts.handlers;
  const editionAlerts = createEditionAlertHandlers({
    artworks: artworkInterestWriter,
    alerts: createDrizzleEditionAlertStore(db, {
      resolveMediaUrl,
      domainEventMode: env.DOMAIN_EVENT_PUBLISH_VALIDATE,
    }),
    links: shopAlerts.backInStock,
  });
  const internalBase = env.OIDC_INTERNAL_BASE_URL ?? env.OIDC_ISSUER_URL;
  const jwksUrl = issuerJwksUrl(internalBase);
  const staffReader = createDrizzleShopStaffMemberReader(db);
  const saleAuthorityWriter = createDrizzleSaleAuthorityWriter(
    db,
    env.DOMAIN_EVENT_PUBLISH_VALIDATE,
  );
  const portalOwnership = createDrizzlePortalOwnershipRepository(db, {
    documentStorage: resolveShopDocumentStorageConfig(env),
  });
  const portalSales = createDrizzlePortalSalesRepository(db);
  const laxPortfolio = createLaxPortfolioHandlers({
    reader: createDrizzlePortalPortfolioRepository(db),
    flags: {
      portalOwnershipEnabled: env.SHOP_PORTAL_OWNERSHIP_ENABLED,
      payoutsEnabled: env.SHOP_PAYOUTS_ENABLED,
    },
    context: {
      shopOrigin: withoutTrailingSlash(env.SHOP_STOREFRONT_URL),
      artOrigin: withoutTrailingSlash(env.LAX_ART_PUBLIC_URL ?? env.SHOP_STOREFRONT_URL),
      legalName: env.LAX_ART_LEGAL_NAME,
    },
    resolveMediaUrl,
  });
  const portalArtist = createDrizzlePortalArtistRepository(db);
  const portalFavorites = createAlertingPortalFavorites(
    createPortalFavoritesHandlers(createDrizzlePortalFavoritesRepository(db)),
    shopAlerts.followAlerts,
  );
  const artworkRegisterRepository = new DrizzleArtworkRegisterRepository(db);
  const laxArtListings = createDrizzleLaxArtListingReader(db);
  const auctionOffers = createHttpAuctionOfferGateway(env);
  const shopUow = createDrizzleShopUnitOfWork(db, env.DOMAIN_EVENT_PUBLISH_VALIDATE);
  const stockLocationStoreOn = (session: Database) => new DrizzleStockLocationStore(session);
  const consignorAgreementStoreOn = (session: Database) =>
    new DrizzleConsignorAgreementStore(session);
  const catalogueChange = new CatalogueChangeService({
    register: artworkRegisterRepository,
    laxArt: createDrizzleLaxArtCatalogueCopyStore(db, shopUow, {
      register: artworkRegisterRepository,
    }),
    bid: auctionOffers,
    resolveImageUrl: resolveMediaUrl,
    audit: {
      append: (record) => shopUow.run((tx) => tx.audit.append(record)),
    },
  });
  const baseAdminRead = createDrizzleAdminReadRepository(db, env, { resolveMediaUrl });
  const adminRead = {
    ...baseAdminRead,
    artworks: withZohoLinks(baseAdminRead.artworks, {
      links: new ArtworkZohoLinkService({
        register: artworkRegisterRepository,
        staffNames: createDrizzleStaffNameReader(db),
        bidDrafts: auctionOffers,
        catalogueChanges: catalogueChange,
      }),
      listings: laxArtListings,
    }),
  };
  const cancellationPolicy = loadShopCancellationPolicy(env);
  const createProductionTask = createCreateProductionTaskHandler({ uow: shopUow });
  const updateFramingTask = createUpdateFramingTaskHandler({ uow: shopUow });
  const requestRefund = createRequestRefundHandler({ uow: shopUow });
  const retryRefund = createRetryRefundHandler({
    uow: shopUow,
    gateway: createStripePaymentRefundGateway({ secretKey: env.STRIPE_SECRET_KEY }),
  });
  const retryCheckoutCleanup = createRetryCheckoutCleanupHandler({ uow: shopUow });
  const markRefundSettledOutside = createMarkRefundSettledOutsideHandler({ uow: shopUow });
  const markRefundReplaced = createMarkRefundReplacedHandler({ uow: shopUow });
  const advanceReturn = createAdvanceReturnHandler({ uow: shopUow });
  const markPayoutPaid = createMarkPayoutPaidHandler({ uow: shopUow });
  const reviewPayoutRefund = createReviewPayoutRefundHandler({ uow: shopUow });
  const updateFulfilment = createUpdateFulfilmentHandler({
    uow: shopUow,
    storefrontUrl: env.SHOP_STOREFRONT_URL,
  });
  const recordPossession = createRecordPossessionHandler({
    uow: shopUow,
    policy: cancellationPolicy,
  });
  const cancelAfterPossession = createCancelAfterPossessionHandler({ uow: shopUow });
  const rejectSaleAuthorityRequest = createRejectSaleAuthorityRequestHandler({ uow: shopUow });
  const linkArtistIdentity = createLinkArtistIdentityHandler({ uow: shopUow });
  const unlinkArtistIdentity = createUnlinkArtistIdentityHandler({ uow: shopUow });
  const artistSeoWriter = createDrizzleArtistSeoWriter(db);
  const eventMode = env.DOMAIN_EVENT_PUBLISH_VALIDATE;
  const createHold = idempotentAdminCommand(
    { uow: shopUow },
    {
      commandType: "stock_hold.create",
      run: (tx, command: CreateStockHoldCommand) =>
        createDrizzleStockHoldWriter(tx, eventMode).createHold(command),
    },
  );
  const stockHolds = {
    releaseHold: idempotentAdminCommand(
      { uow: shopUow },
      {
        commandType: "stock_hold.release",
        run: (tx, command: ReleaseStockHoldCommand) =>
          createDrizzleStockHoldWriter(tx, eventMode).releaseHold(command),
      },
    ),
  };
  const createStockHold = createCreateStockHoldHandler({ createHold, staffReader });
  const saleFees = {
    approveFee: idempotentAdminCommand(
      { uow: shopUow },
      {
        commandType: "sale_fee.approve",
        run: (tx, command: ApproveSaleFeeCommand) =>
          createDrizzleSaleFeeWriter(tx, eventMode).approveFee(command),
      },
    ),
  };
  const gallerySales = createGallerySaleCommands({
    uow: shopUow,
    domainEventMode: eventMode,
    vatPolicy: loadShopVatPolicy(env),
  });
  const thirdPartySales = {
    recordSale: idempotentAdminCommand(
      { uow: shopUow },
      {
        commandType: "third_party_sale.record",
        run: (tx, command: RecordThirdPartySaleCommand) =>
          createDrizzleThirdPartySaleWriter(tx, eventMode).recordSale(command),
      },
    ),
  };
  const adminImportArtwork = idempotentAdminCommand(
    { uow: shopUow },
    {
      commandType: "artwork.import",
      run: (tx, command: ImportArtworkCommand) =>
        createImportArtworkHandler(
          createDrizzleArtworkImportRepository(tx, eventMode, originalOffers),
        )(command),
    },
  );
  const adminGrantSaleAuthority = idempotentAdminCommand(
    { uow: shopUow },
    {
      commandType: "sale_authority.grant",
      run: (tx, command: GrantSaleAuthorityCommand) =>
        createDrizzleSaleAuthorityWriter(tx, eventMode).grantSaleAuthority(command),
    },
  );
  const merchandiseStock = createDrizzleMerchandiseStockWriter(shopUow);
  const merchandiseCatalogue = createDrizzleMerchandiseCatalogueWriter(shopUow);
  const editionRunUow = createDrizzleEditionRunUnitOfWork(shopUow);
  const editionRuns = createEditionRunServices({
    uow: editionRunUow,
    clock: { now: () => new Date() },
    laxCertificatesEnabled: () => env.SHOP_LAX_CERTIFICATES_ENABLED,
  });
  const printFulfilment = createPrintFulfilmentServices({
    uow: createDrizzlePrintFulfilmentUnitOfWork(shopUow),
    pickList: createDrizzlePickListReader(db),
    staffNames: createDrizzleStaffNameReader(db),
    certificateSettings: { laxCertificatesEnabled: () => env.SHOP_LAX_CERTIFICATES_ENABLED },
    clock: { now: () => new Date() },
  });
  const artworkCatalogue = createDrizzleArtworkCatalogueWriter(shopUow, {
    resolveMediaUrl,
    editionRuns: editionRuns.recorder,
    originalPrints: editionRuns.originalPrintsRecorder,
    releaseAlerts: shopAlerts.announcer,
    offers: originalOffers,
  });
  const artistCatalogue = createDrizzleArtistCatalogueWriter(shopUow);
  const zohoArtworkSyncRuns = new DrizzleZohoArtworkSyncStore(db);
  const zohoListingRuns = new DrizzleZohoListingRunStore(db);
  const zohoCatalogueRuns = new DrizzleZohoCatalogueSyncStore(db);
  const zohoSyncHealth = new DrizzleZohoSyncHealthStore(db);
  const originalMoveReader = createDrizzleOriginalMoveReader(db);
  const artworkRegister = new DrizzleArtworkRegisterRepository(db);
  const moveAgreements = new MoveAgreementService({
    reads: createDrizzleMoveAgreementReads(db, consignorAgreementStoreOn),
  });
  const inventoryMoves = new OriginalMoveService({
    originals: originalMoveReader,
    register: artworkRegister,
    history: artworkRegister,
    auction: auctionOffers,
    agreements: moveAgreements,
    withdrawFromLaxArt: async ({ artworkId, actorSubjectId }) => {
      await artworkCatalogue.setVisibility({
        artworkId,
        action: "unpublish",
        actorSubjectId,
        idempotencyKey: randomUUID(),
      });
    },
    resolveImageUrl: resolveMediaUrl,
  });
  const reopenArtListing = new ReopenArtListingService({
    originals: originalMoveReader,
    register: artworkRegister,
    restoreListing: async ({ artworkId, actor }) => {
      await artworkCatalogue.setVisibility({
        artworkId,
        action: "restore",
        actorSubjectId: actor,
        idempotencyKey: randomUUID(),
      });
    },
  });
  const homeFeatures = createHomeFeaturesService({
    uow: createDrizzleHomeFeaturesUnitOfWork(shopUow, { resolveMediaUrl }),
    lists: createDrizzleHomeFeatureListReader(db, { resolveMediaUrl }),
    clock: { now: () => new Date() },
  });
  const homeCoverService = createHomeCoverService({
    uow: createDrizzleHomeCoverUnitOfWork(shopUow),
    reader: { read: () => readHomeCover(db) },
    pictures: createDrizzleHomeCoverPictures(db, {
      storage: shopMediaStorage?.storage ?? null,
      resolveMediaUrl,
    }),
    measuring: {
      analyser: new SharpCoverImageAnalyser(),
      probe: createSharpImageProbe(logColourMiss),
    },
    clock: { now: () => new Date() },
  });
  const framing = createFramingService({
    uow: createDrizzleFramingUnitOfWork(shopUow),
    lists: createDrizzleFramingListReader(db),
  });
  const deliveryRegionsReader = { read: () => readDeliveryRegions(db) };
  const deliveryRegions = createDeliveryRegionsService({
    uow: createDrizzleDeliveryRegionsUnitOfWork(shopUow),
    reader: deliveryRegionsReader,
    clock: { now: () => new Date() },
  });
  const deliveryQuotes = createDeliveryQuoteStaffService({
    uow: createDrizzleDeliveryQuoteStaffUnitOfWork(shopUow, {
      notifications,
      storefrontUrl: env.SHOP_STOREFRONT_URL,
    }),
    reader: createDrizzleDeliveryQuoteStaffReader(db),
    orders: createDrizzleDeliveryQuoteOrderReleaser(db),
    clock: { now: () => new Date() },
  });
  const editionFraming = createEditionFramingService({
    uow: createDrizzleEditionFramingUnitOfWork(shopUow),
  });
  const artCache =
    env.ART_REVALIDATE_URL && env.ART_REVALIDATE_SECRET
      ? createHttpArtCacheInvalidator({
          url: env.ART_REVALIDATE_URL,
          secret: env.ART_REVALIDATE_SECRET,
        })
      : noopArtCacheInvalidator;
  const shopCache =
    env.SHOP_REVALIDATE_URL && env.SHOP_REVALIDATE_SECRET
      ? createHttpShopCacheInvalidator({
          url: env.SHOP_REVALIDATE_URL,
          secret: env.SHOP_REVALIDATE_SECRET,
        })
      : noopShopCacheInvalidator;
  const adjustMerchandiseStock = createAdjustMerchandiseStockHandler({ merchandiseStock });
  const createMerchandiseProduct = createCreateMerchandiseProductHandler({ merchandiseStock });
  const invoiceGateway = createStripeShopInvoiceGateway({ secretKey: env.STRIPE_SECRET_KEY });
  const connectPlatformKey = env.STRIPE_SHOP_CONNECT_PLATFORM_KEY;
  const connectGateway = env.STRIPE_SECRET_KEY
    ? createStripeShopConnectGateway({
        secretKey: env.STRIPE_SECRET_KEY,
        platformKey: connectPlatformKey,
      })
    : null;
  const payeeConnectAccounts = createDrizzleShopPayeeConnectAccountRepository(
    db,
    connectPlatformKey,
  );
  const payeeConnect = createDrizzleShopPayeeConnectService({
    db,
    accounts: payeeConnectAccounts,
    gateway: connectGateway,
    publishableKey: env.STRIPE_PUBLISHABLE_KEY ?? null,
    storefrontOrigins,
    failClosedConnectUrls: env.NODE_ENV === "production",
  });
  const syncConnectAccount = connectGateway
    ? createSyncConnectAccountHandler({ gateway: connectGateway, accounts: payeeConnectAccounts })
    : async () => "ignored" as const;
  const originalSaleWriterFor = (writerDb: Database) =>
    createDrizzleOriginalSaleWriter({
      db: writerDb,
      uow: shopUow,
      invoiceGateway,
      payments: invoiceGateway,
      domainEventMode: env.DOMAIN_EVENT_PUBLISH_VALIDATE,
      offers: originalOffers,
    });
  const originalSales = originalSaleWriterFor(db);
  const adminOriginalSales = {
    ...originalSales,
    createReservation: idempotentAdminCommand(
      { uow: shopUow },
      {
        commandType: "original_sale.create",
        run: (tx, command: CreateOriginalSaleCommand) =>
          originalSaleWriterFor(tx).createReservation(command),
      },
    ),
  };
  const healthDeps = {
    checkConnectivity: () => readiness.checkConnectivity(),
    checkCatalogueSchema: () => readiness.checkCatalogueSchema(),
  };
  const shopMediaAssets = createDrizzleShopMediaAssetRepository(db);
  const shopMediaUpload = shopMediaStorage
    ? createShopMediaUploadHandlers({
        storage: shopMediaStorage.storage,
        repository: shopMediaAssets,
        imageProbe: createSharpImageProbe(logColourMiss),
      })
    : null;
  const artistApplications = createArtistApplicationServices({
    db,
    uow: shopUow,
    resolveMediaUrl,
    mediaUploads: shopMediaUpload,
    mediaAssets: shopMediaAssets,
    staffReader,
    rateLimitCounter,
    artPublicUrl: env.LAX_ART_PUBLIC_URL ?? env.SHOP_STOREFRONT_URL,
    onRateLimitUnavailable: (error) =>
      console.warn("artist_application_rate_limit_unavailable", {
        reason: error instanceof Error ? error.name : "unknown",
      }),
  });
  const previewSecret =
    env.SHOP_EDITORIAL_PREVIEW_SECRET ??
    (env.NODE_ENV !== "production" ? env.SHOP_API_BFF_TOKEN : undefined);
  const editorial: EditorialRoutesDeps | null =
    env.SHOP_EDITORIAL_ENABLED && previewSecret
      ? {
          editorial: createDrizzleEditorialRepository(db, {
            resolveMediaUrl,
            enquiryFollowUp,
            ...(env.SHOP_ENQUIRY_NOTIFICATION_EMAIL
              ? {
                  generalEnquiryAlerts: {
                    notifications,
                    opsEmail: env.SHOP_ENQUIRY_NOTIFICATION_EMAIL,
                  },
                }
              : {}),
          }),
          links: createEditorialLinksService(
            createDrizzleEditorialLinksRepository(db, { resolveMediaUrl }),
          ),
          help: createDrizzleHelpRepository(db, { resolveMediaUrl }),
          search: createDrizzleEditorialSearchReader(db, { resolveMediaUrl }),
          previewSecret,
          enquiryRateLimiter,
          enquiryIdentities,
          artCache,
        }
      : null;
  return {
    db,
    alertRetention: createShopAlertRetentionStore(db),
    unappliedMoney,
    moneyPause: soldAttentionStore,
    app: {
      env,
      auth: {
        jwksUrl,
        issuer: env.OIDC_ISSUER_URL,
        bffToken: env.SHOP_API_BFF_TOKEN,
      },
      commerce: {
        ...commerce,
        orderProblems: {
          writer: createDrizzleOrderProblemReportWriter(db, {
            notifications,
            opsEmail: env.SHOP_ENQUIRY_NOTIFICATION_EMAIL ?? env.SHOP_OPS_ALERT_EMAIL ?? null,
          }),
          rateLimiter: enquiryRateLimiter,
        },
      },
      stripeWebhook,
      health: healthDeps,
      staffReader,
      admin: {
        featureFlags: createShopFeatureFlagsReader(env),
        stepUpMaxAuthAgeSeconds: env.SHOP_ADMIN_FINANCE_MAX_AUTH_AGE_SECONDS,
        health: healthDeps,
        importArtwork: adminImportArtwork,
        grantSaleAuthority: adminGrantSaleAuthority,
        getSaleAuthorityRequest: (requestId) =>
          adminRead.saleAuthorityRequests.getRequestById(requestId),
        rejectSaleAuthorityRequest,
        adminRead,
        artistApplicationReview: artistApplications.review,
        enquiryInbox: createEnquiryInboxService({
          repository: createDrizzleEnquiryInboxRepository(db, { resolveMediaUrl }),
          staffReader,
        }),
        leads: new LeadsService(createDrizzleLeadReader(db)),
        artworkRegister: new ArtworkRegisterReviewService({
          queue: new DrizzleArtworkRegisterQueueReader(db),
          overview: createDrizzleRegisterOverviewReader(db, registerRowToEntry),
          register: artworkRegisterRepository,
          resolver: artworkRegisterRepository,
          soldAttention: soldAttentionStore,
          runs: zohoArtworkSyncRuns,
          listingRuns: zohoListingRuns,
          catalogueRuns: zohoCatalogueRuns,
          staffNames: createDrizzleStaffNameReader(db),
          listings: laxArtListings,
          catalogueChanges: catalogueChange,
          auction: inventoryMoves,
        }),
        soldAttention: new SoldAttentionReviewService({
          queue: soldAttentionStore,
          lots: new DrizzleLotNumberReader(db),
          sales: artworkRegisterRepository,
          audit: (row) => insertShopAdminAudit(db, row),
        }),
        restrictedMaterial: new RestrictedMaterialClearanceService({
          register: artworkRegisterRepository,
          audit: (row) => insertShopAdminAudit(db, row),
          // The clearance and its audit commit together.
          transaction: createRestrictedMaterialClearanceTransaction(
            db,
            (session) => new DrizzleArtworkRegisterRepository(session),
          ),
        }),
        zohoSyncHealth: new ZohoSyncHealthService({
          health: zohoSyncHealth,
          inboundRuns: zohoArtworkSyncRuns,
          listingRuns: zohoListingRuns,
          outbound: new DrizzleZohoOutboundQueueReader(db),
          drift: new DrizzleZohoDriftReader(db),
        }),
        zohoMirror: new ZohoMirrorStatusService({
          ledger: new DrizzleZohoMirrorLedgerReader(db),
          orders: createDrizzleOrderPaymentStateReader(db),
          modes: {
            order: env.ZOHO_FULFILMENT_MIRROR_MODE ?? null,
            artwork: env.ZOHO_ARTWORK_WRITEBACK_MODE ?? null,
          },
          artworkListingMode: env.ZOHO_ARTWORK_LISTING_MODE ?? null,
        }),
        catalogueChange,
        offerOnLaxArt: new OfferOnLaxArtService({
          register: artworkRegisterRepository,
          artists: createDrizzleLaxArtArtistDirectory(db),
          listings: laxArtListings,
          drafts: createDrizzleLaxArtDraftWriter(shopUow, {
            registerFor: (session) => artworkRegisterRepository.withExecutor(session),
            listings: laxArtListings,
          }),
          agreements: moveAgreements,
        }),
        zohoLink: new ZohoLinkService({
          listings: createDrizzleZohoLinkListingReader(db),
          records: createDrizzleZohoLinkRecordReader(db, registerRowToEntry),
          staffNames: createDrizzleStaffNameReader(db),
          imageUrl: resolveMediaUrl,
          artists: createDrizzleLaxArtArtistDirectory(db),
          writer: createDrizzleZohoLinkWriter(shopUow, {
            registerFor: (session) => artworkRegisterRepository.withExecutor(session),
            lockFor: (session) =>
              new ArtworkOfferLock(artworkRegisterRepository.withExecutor(session)),
            toEntry: registerRowToEntry,
          }),
          settings: createDrizzleZohoLinkSettings(db),
        }),
        accountingQueue: createLaxAdminAccountingQueue({
          repos: createAccountingRepositories(db, { now: () => new Date() }),
          uow: shopUow,
          shopDelivery: new DrizzleShopDeliveryReader(db),
        }),
        accountingBooksStatus: createBooksStatusReader(db),
        stockLocations: createStockLocationService({
          uow: shopUow,
          reads: createDrizzleStockLocationReads(db, stockLocationStoreOn),
          writesFor: createDrizzleStockLocationWritesFor(stockLocationStoreOn),
          staffNames: createDrizzleStaffNameReader(db),
        }),
        codeRegistry: createCodeRegistryService({
          uow: shopUow,
          reads: createDrizzleCodeRegistryReads(db),
          writesFor: createDrizzleCodeRegistryWritesFor(
            (session: Database) => new DrizzleCodeRegistryStore(session),
          ),
        }),
        consignorAgreements: createConsignorAgreementService({
          uow: shopUow,
          reads: createDrizzleConsignorAgreementReads(db, consignorAgreementStoreOn),
          writesFor: createDrizzleConsignorAgreementWritesFor(consignorAgreementStoreOn),
          files: shopMediaStorage ? createConsignorAgreementFiles(shopMediaStorage.storage) : null,
        }),
        artworkConsignors: createArtworkConsignorService({
          uow: shopUow,
          reads: createDrizzleArtworkConsignorReads(db, consignorAgreementStoreOn),
          writesFor: createDrizzleArtworkConsignorWritesFor(consignorAgreementStoreOn),
          staffNames: createDrizzleStaffNameReader(db),
        }),
        releaseAlertSummary: shopAlerts.summary,
        releaseAlertSends: shopAlerts.sendLog,
        printParties: createDrizzlePrintPartyStore(db),
        guestErasure: new GuestErasureService(
          createDrizzleGuestErasureStore(db, {
            domainEventMode: env.DOMAIN_EVENT_PUBLISH_VALIDATE,
            alerts: new ShopAlertSubscriberEraser(),
          }),
        ),
        productionTasks: createProductionTaskService({
          repository: createDrizzleProductionTaskRepository(db),
          staffReader,
        }),
        savedViews: createSavedViewService({ repository: createDrizzleSavedViewRepository(db) }),
        staffReader,
        createProductionTask,
        updateFramingTask,
        listFramingDue: () => listFramingDue(db),
        updateFulfilment,
        recordPossession,
        cancelAfterPossession,
        requestRefund,
        retryRefund,
        retryCheckoutCleanup,
        markRefundSettledOutside,
        markRefundReplaced,
        advanceReturn,
        markPayoutPaid,
        reviewPayoutRefund,
        saleFees,
        stockHolds,
        createStockHold,
        adjustMerchandiseStock,
        createMerchandiseProduct,
        merchandiseCatalogue,
        artworkCatalogue,
        inventoryMoves,
        editionRuns,
        printCatalogueMaster: env.PRINT_CATALOGUE_MASTER,
        printFulfilment,
        artistCatalogue,
        artCache,
        shopCache,
        homeFeatures,
        homeCover: createAdminHomeCoverPort(homeCoverService, resolveMediaUrl),
        framing,
        editionFraming,
        deliveryRegions,
        deliveryQuotes,
        exportPaymentEnabled: env.SHOP_EXPORT_PAYMENT_ENABLED,
        thirdPartySales,
        gallerySales,
        originalSales: adminOriginalSales,
        linkArtistIdentity,
        unlinkArtistIdentity,
        updateArtistSeo: (artistId, fields) => artistSeoWriter.updateArtistSeo(artistId, fields),
        shopMediaUpload,
      },
      portal: {
        portalOwnership,
        portalSales,
        portalArtist,
        portalFavorites,
        laxPortfolio,
        artistApplications: artistApplications.applicant,
      },
      identityDeletion: {
        eligibility: createShopDeletionEligibilityService({
          reader: createDrizzleDeletionEligibilityRepository(db),
          origins: storefrontOrigins,
        }),
        machine: {
          clientId: env.IDENTITY_MACHINE_CLIENT_ID,
          clientSecret: env.IDENTITY_MACHINE_CLIENT_SECRET,
        },
      },
      inventory: {
        reopen: reopenArtListing,
        lookup: createDrizzleArtListingLookup(db),
        qcReady: createDrizzleQcReadyToPack(db, createDrizzleProductionTaskRepository(db)),
        printCatalogue: createZohoPrintCatalogueService({
          uow: createDrizzleZohoPrintCatalogueUnitOfWork(shopUow, editionRunUow),
          runs: editionRuns.runs,
          printsFromOriginal: editionRuns.printsFromOriginal,
        }),
        printCatalogueMaster: env.PRINT_CATALOGUE_MASTER,
        machine: {
          clientId: env.INVENTORY_MACHINE_CLIENT_ID,
          clientSecret: env.INVENTORY_MACHINE_CLIENT_SECRET,
        },
      },
      identitySubjectExport: {
        exports: new SubjectExportService(
          createShopSubjectExportRegistry({
            db,
            origins: storefrontOrigins,
            files: new SubjectExportFileSigner(
              shopMediaStorage?.storage ?? unconfiguredSubjectExportStorage,
            ),
          }),
        ),
        machine: {
          clientId: env.IDENTITY_SUBJECT_EXPORT_CLIENT_ID,
          clientSecret: env.IDENTITY_SUBJECT_EXPORT_CLIENT_SECRET,
        },
      },
      payeeConnect,
      stripeConnectWebhook: {
        webhookSecret: env.STRIPE_SHOP_CONNECT_WEBHOOK_SECRET,
        verifyWebhook: constructStripeWebhookEvent,
        syncAccount: syncConnectAccount,
      },
      catalogue: {
        listPublicArtworks: createListPublicArtworksHandler(catalogueReader),
        getPublicArtwork: createGetPublicArtworkHandler(catalogueReader),
        listArtworkObjectTypeFacets: createListArtworkObjectTypeFacetsHandler(catalogueReader),
        countArtworkFacets: createCountArtworkFacetsHandler(catalogueReader),
        listPublicCategories: createListPublicCategoriesHandler(categoryReader),
        deliveryRegions: deliveryRegionsReader,
        homeCover: createPublicHomeCoverReader(homeCoverService, resolveMediaUrl),
        getPublicCategory: createGetPublicCategoryHandler(categoryReader),
        listPublicArtists: createListPublicArtistsHandler(artistReader),
        getPublicArtist: createGetPublicArtistHandler(artistReader),
      },
      framing: {
        framingEnabled: env.SHOP_FRAMING_ENABLED,
        reader: createDrizzleEditionFramingReader(db),
      },
      merchandise: {
        listPublicMerchandiseProducts:
          createListPublicMerchandiseProductsHandler(merchandiseReader),
        getPublicMerchandiseProduct: createGetPublicMerchandiseProductHandler(merchandiseReader),
      },
      artistApplicant: artistApplications.applicant,
      interest: {
        registerArtworkInterest: createRegisterArtworkInterestHandler(artworkInterestWriter),
        getArtworkInterest: createGetArtworkInterestHandler(artworkInterestWriter),
        enquiryRateLimiter,
        enquiryIdentities,
        editionAlerts,
        editionAlertRateLimiter,
        releaseAlerts,
        releaseAlertRateLimiter,
        accountEmailAlerts: createAccountEmailAlertHandlers({
          preferences: shopAlerts.preferences,
          countWaitingEditions: async (identitySubjectId) =>
            (await editionAlerts.listForSubject(identitySubjectId)).length,
        }),
      },
      editorial,
    },
    importArtwork,
    grantStaffRole: async (input) => {
      await grantShopStaffRole(db, input);
    },
    grantSaleAuthority: (command) => saleAuthorityWriter.grantSaleAuthority(command),
    async seedCatalogue(): Promise<void> {
      await seedShopFoundationCatalogue(importArtwork, db, (command) =>
        saleAuthorityWriter.grantSaleAuthority(command),
      );
      await seedShopStorefrontCuration(db, createDrizzleStorefrontCurationWriter);
    },
    async seedAcceptancePortal(identitySubjectId: string, displayName?: string): Promise<void> {
      await seedAcceptancePortalFixtures(
        db,
        (command) => saleAuthorityWriter.grantSaleAuthority(command),
        {
          identitySubjectId,
          ...(displayName ? { displayName } : {}),
        },
      );
    },
    async queueFinanceOpsAlert(input: {
      idempotencyKey: string;
      action: string;
      orderId: string;
      detail: string;
      operator: string;
      reason: string;
      host: string;
    }): Promise<void> {
      const opsEmail = env.SHOP_OPS_ALERT_EMAIL ?? env.SHOP_ENQUIRY_NOTIFICATION_EMAIL ?? null;
      if (!opsEmail?.includes("@")) {
        return;
      }
      await notifications.queueCheckoutOpsAlert(db, {
        idempotencyKey: input.idempotencyKey,
        opsEmail,
        alertKind: `Shop ops: ${input.action}`,
        orderId: input.orderId,
        detail: `${input.detail}\n\nOperator: ${input.operator}\nReason: ${input.reason}\nHost: ${input.host}`,
      });
    },
    backfillRefundReview: (input) => runRefundReviewBackfill(db, input),
    async reportPhase2BackfillDryRun(): Promise<unknown[]> {
      const result = await db.execute(sql`
        SELECT o.id AS order_id, o.status, o.paid_at,
          (SELECT COUNT(*)::int FROM shop_payout_ledger p
            JOIN shop_order_line l ON l.id = p.order_line_id WHERE l.order_id = o.id) AS payout_rows,
          (SELECT COUNT(*)::int FROM shop_fulfilment f WHERE f.order_id = o.id) AS fulfilment_rows
        FROM shop_order o
        WHERE o.status = 'paid'
        ORDER BY o.paid_at ASC NULLS LAST
        LIMIT 500
      `);
      return result.rows as unknown[];
    },
    async close() {
      await rateLimitRedis?.quit();
      await closeDb(db);
    },
  };
}
