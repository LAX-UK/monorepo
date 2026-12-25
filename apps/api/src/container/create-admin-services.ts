import type { Database } from "@auction/db";
import { DEPARTMENTS } from "@auction/domain";
import {
  DrizzleAdminHomeMetricsReader,
  DrizzleAdminHomeQueueAgesReader,
  DrizzleAdminSubmissionsSummaryReader,
  DrizzleAtgHammerReader,
  DrizzleCollectionBookingRepository,
  DrizzleDeliveryPaidWithInvoiceReader,
  DrizzleDomainEventDeliveryRepository,
  DrizzleEmailBlockRepository,
  DrizzleExportJobRepository,
  DrizzlePayoutSendRepository,
  DrizzlePersonEmailDeliveryReader,
} from "@auction/persistence/repositories";
import { bindEmailAddressReactivationQueue } from "@auction/queues";
import type { Env } from "../env.js";
import { RedisIdempotencyStore } from "../infrastructure/redis-idempotency.store.js";
import { createBaseLogger } from "../lib/logger.js";
import { AdminLotAttentionService } from "../services/admin/admin-lot-attention.service.js";
import { AdminLotDetailMetricsService } from "../services/admin/admin-lot-detail-metrics.service.js";
import { AdminLotOverviewKpiTrendService } from "../services/admin/admin-lot-overview-kpi-trend.service.js";
import { AdminLotsEndedKpiTrendService } from "../services/admin/admin-lots-ended-kpi-trend.service.js";
import { AdminLotsHammerKpiTrendService } from "../services/admin/admin-lots-hammer-kpi-trend.service.js";
import { AdminLotsKpiTrendService } from "../services/admin/admin-lots-kpi-trend.service.js";
import { AdminLotsListSummaryService } from "../services/admin/admin-lots-list-summary.service.js";
import { AdminLotsLiveKpiTrendService } from "../services/admin/admin-lots-live-kpi-trend.service.js";
import {
  createAdminNavCountsAuthorityPorts,
  createAdminNavCountsDeps,
} from "../services/admin/admin-nav-counts.deps.js";
import { AdminNavCountsService } from "../services/admin/admin-nav-counts.service.js";
import { AdminPaymentsKpiTrendService } from "../services/admin/admin-payments-kpi-trend.service.js";
import { AdminPayoutsKpiTrendService } from "../services/admin/admin-payouts-kpi-trend.service.js";
import { AdminSaleAttentionService } from "../services/admin/admin-sale-attention.service.js";
import { AdminSaleDetailMetricsService } from "../services/admin/admin-sale-detail-metrics.service.js";
import { AdminSaleOverviewKpiTrendService } from "../services/admin/admin-sale-overview-kpi-trend.service.js";
import { AdminSalesKpiTrendService } from "../services/admin/admin-sales-kpi-trend.service.js";
import { AdminSalesListSummaryService } from "../services/admin/admin-sales-list-summary.service.js";
import { AdminSubmissionsKpiTrendService } from "../services/admin/admin-submissions-kpi-trend.service.js";
import {
  attachAdminDashboardMetrics,
  attachAdminDetailBoardServices,
  createAdminRouteServices,
} from "../services/admin/create-admin-route-services.js";
import { attachAdminSatelliteServices } from "../services/admin/create-admin-satellite-services.js";
import { AdminFailedJobsService } from "../services/admin/failed-jobs/admin-failed-jobs.service.js";
import { DomainEventFailedJobAuditTrail } from "../services/admin/failed-jobs/failed-job-audit-trail.js";
import { AccountingDocumentsSource } from "../services/admin/failed-jobs/sources/accounting-documents.source.js";
import { BackgroundJobsSource } from "../services/admin/failed-jobs/sources/background-jobs.source.js";
import { IntegrationDeliveriesSource } from "../services/admin/failed-jobs/sources/integration-deliveries.source.js";
import { AdminHomeMetricsService } from "../services/admin/home-metrics/admin-home-metrics.service.js";
import type { BuyerDefaultService } from "../services/buyer-default/buyer-default.service.js";
import type { AdminRouteServices } from "../services/interfaces/admin-routes.js";
import type { IPayoutStatementApplicationService } from "../services/interfaces/finance-routes/finance-payout-statement.js";
import { createAccountingQueue } from "./create-accounting-queue.js";
import type { ContainerBiddingSaleroom } from "./create-bidding-saleroom.js";
import { createBooksConnection } from "./create-books-connection.js";
import type { ContainerCatalogServices } from "./create-catalog-services.js";
import type { ContainerComplianceMedia } from "./create-compliance-media.js";
import { createAdminDisputeDesk } from "./create-dispute-services.js";
import type { ContainerInfra } from "./create-infra.js";
import type { ContainerPaymentsServices } from "./create-payments-services.js";
import type { ContainerPlatformServices } from "./create-platform-services.js";
import type { ContainerRepositories } from "./create-repositories.js";
import type { ContainerUserMiscServices } from "./create-user-misc-services.js";

export type ContainerAdminServices = {
  admin: AdminRouteServices;
};

export type CreateAdminServicesInput = {
  env: Env;
  db: Database;
  infra: ContainerInfra;
  repos: ContainerRepositories;
  platform: ContainerPlatformServices;
  complianceMedia: ContainerComplianceMedia;
  catalog: ContainerCatalogServices;
  payments: ContainerPaymentsServices;
  bidding: ContainerBiddingSaleroom;
  userMisc: ContainerUserMiscServices;
  payoutStatementApplication: IPayoutStatementApplicationService;
  buyerDefaultService: BuyerDefaultService;
  /** Parsed once in the container, shared with the sign-in route. */
  laxAuctionsRecordingFrom: Date | null;
};

export function createAdminServices(input: CreateAdminServicesInput): ContainerAdminServices {
  const { env, db, infra, repos, platform, complianceMedia, catalog, payments, bidding, userMisc } =
    input;
  const { redis, cache } = infra;
  const {
    lotRepo,
    paymentRepo,
    saleRepo,
    payoutRepository,
    itemSubmissionRepository,
    saleOverviewKpiTrendReader,
    saleRevenueSnapshotReader,
    repoFactory,
    emailObservabilityRepository,
    attentionFeedReader,
    xeroConnRepo,
    xeroWebhookEventRepository,
    paymentExtRepo,
    userRepo,
    legalEntityRepository,
    adminDomainEventReader,
    adminFinanceIssueSnapshotReader,
    adminManualReviewPaymentReader,
    adminManualReviewPaymentEnrichmentReader,
    adminOnboardingIssuesReader,
    adminReviewTaskReader,
    adminReviewTaskRepository,
    adminWorkItemsReader,
    adminSaleReadinessReader,
    adminSaleLiveProgressReader,
    adminLegalEntityBrowseReader,
    adminDisputeCaseEnrichmentReader,
    disputeAllocationQueueReader,
    impersonationSessionRepository,
    impersonationDomainEventReader,
    failedJobReviewRepository,
    integrationDeadLetterRepository,
  } = repos;
  const {
    domainEventSink,
    impersonationAuditService,
    cachedUserSuspensionChecker,
    legalEntityLifecycleAdminService,
    artistRegistryService,
    stripeConnectService,
  } = platform;
  const {
    legalEntityDocumentAdminService,
    amlService,
    amlScreeningReader,
    adminSourceOfFundsQueryService,
    sourceOfFundsService,
    sourceOfFundsDocumentCollectionService,
    sourceOfFundsDocumentReviewService,
    mediaUrlResolver,
    mediaAssetEnricher,
  } = complianceMedia;
  const {
    categoryService,
    artistProfileService,
    itemSubmissionAdminApi,
    lotService,
    adminLotBrowseService,
    lotTransitionOrchestrator,
    lotLifecycleQueryService,
    resolvePlatformCatalogLegalEntityId,
    qrCodeService,
    qrCodeAnalytics,
    conditionReportService,
    saleroomCheckInService,
    telephoneBidBookingService,
  } = catalog;
  const {
    paymentAdminService,
    xeroOAuthService,
    lotFulfilmentService,
    lotFulfilmentRepository,
    adminMetricsService,
  } = payments;
  const {
    saleRegistrationService,
    saleroomService,
    adminSaleOperationsSnapshotService,
    bidService,
    saleroomOnBlockPolicy,
    displayPairingService,
    displayOverlayService,
  } = bidding;
  const {
    adminUserService,
    profileService,
    invitationService,
    invitationRepository,
    adminPaymentListQueryService,
  } = userMisc;
  const { adminUserReader } = repos;

  const accounting = createAccountingQueue({ db, domainEventSink, env });
  const adminBase = createAdminRouteServices({
    transactionRunner: platform.transactionRunner,
    domainEventSink,
    impersonationSessionRepository,
    impersonationDomainEventReader,
    impersonationAuditService,
    userSuspensionChecker: cachedUserSuspensionChecker,
    legalEntityRepository,
    legalEntityLifecycleAdminService,
    legalEntityDocumentAdminService,
    categoryService,
    artistProfileService,
    emailObservabilityRepository,
    personEmailDeliveryReader: new DrizzlePersonEmailDeliveryReader(db),
    emailBlockRepository: new DrizzleEmailBlockRepository(db),
    emailReactivation: bindEmailAddressReactivationQueue(infra.emailQueue),
    adminUserService,
    adminUserReader,
    profileService,
    adminMetricsService,
    attentionFeedReader,
    itemSubmissionAdminApi,
    paymentService: paymentAdminService,
    unappliedMoneyHandling: payments.unappliedMoneyHandling,
    paymentGroupDeliveryRefunds: payments.paymentGroupDeliveryRefunds,
    adminPaymentListQueryService,
    lotService,
    adminLotBrowseService,
    lotTransitionOrchestrator,
    buyerDefaultService: input.buyerDefaultService,
    lotLifecycleQueryService,
    saleRegistrationService,
    artistRegistryService,
    resolvePlatformCatalogLegalEntityId,
    invitationService,
    invitationRepository,
    xeroOAuthService,
    xeroConnectionRepository: xeroConnRepo,
    xeroWebhookEventRepository,
    paymentExternalRefRepository: paymentExtRepo,
    userRepository: userRepo,
    staffRoleReader: repos.staffRoster,
    displayPairingService,
    displayOverlayService,
    qrCodeService,
    qrCodeAnalytics,
    conditionReportService,
    conditionReportRequestRepository: repos.conditionReportRequestRepository,
    mediaUrlResolver,
    mediaAssetEnricher,
    saleCoverRepository: repos.saleCoverRepository,
    bidHomeSettings: repos.bidHomeSettings,
    pageCoverRepository: repos.pageCoverRepository,
    coverAnalysisReader: repos.coverAnalysisReader,
    amlService,
    amlScreeningReader,
    adminSourceOfFundsQueryService,
    sourceOfFundsService,
    sourceOfFundsDocumentCollectionService,
    sourceOfFundsDocumentReviewService,
    stripeConnectService,
    saleroomService,
    adminSaleOperationsSnapshotService,
    saleroomCheckInService,
    saleExpectedGuestsReader: repos.saleExpectedGuestsReader,
    lotFulfilmentService,
    lotFulfilmentRepository,
    collectionBookings: new DrizzleCollectionBookingRepository(db),
    deliveriesPaidWithInvoice: new DrizzleDeliveryPaidWithInvoiceReader(db),
    bidService,
    saleroomOnBlockPolicy,
    paddleService: catalog.paddleService,
    telephoneBidBookingService,
    redis,
    payoutSendNowClaims: new RedisIdempotencyStore(redis),
    payoutSender: platform.payoutSender,
    payoutSendRepository: new DrizzlePayoutSendRepository(db),
    findLotById: async (lotId) => {
      const lot = await repoFactory.root.lot.findById(lotId);
      if (!lot?.saleId) return null;
      return { id: lot.id, saleId: lot.saleId };
    },
    adminDomainEventReader,
    adminFinanceIssueSnapshotReader,
    adminManualReviewPaymentReader,
    adminManualReviewPaymentEnrichmentReader,
    adminOnboardingIssuesReader,
    adminReviewTaskReader,
    adminWorkItemsReader,
    adminSaleReadinessReader,
    adminSaleLiveProgressReader,
    adminLegalEntityBrowseReader,
    adminDisputeCaseEnrichmentReader,
    disputeAllocationQueueReader,
    disputeDesk: createAdminDisputeDesk({ db, allocator: payments.disputeAllocationService }),
    accountingQueue: accounting.accountingQueue,
    accountingScope: accounting.scope,
    booksConnection: createBooksConnection({
      db,
      redis,
      env,
      logger: createBaseLogger(env).child({ module: "books-connection" }),
    }),
    bidRepo: repoFactory.root.bid,
    payoutService: platform.payoutService,
    payoutRepository,
    payoutSettlementService: platform.payoutSettlementService,
    payoutStatementApplication: input.payoutStatementApplication,
    env,
    laxAuctionsRecordingFrom: input.laxAuctionsRecordingFrom,
  });

  const adminLotsKpiTrendService = new AdminLotsKpiTrendService(lotRepo);
  const adminLotsEndedKpiTrendService = new AdminLotsEndedKpiTrendService(lotRepo);
  const adminLotsLiveKpiTrendService = new AdminLotsLiveKpiTrendService(lotRepo);
  const adminLotsHammerKpiTrendService = new AdminLotsHammerKpiTrendService(lotRepo);
  const adminPaymentsKpiTrendService = new AdminPaymentsKpiTrendService(paymentRepo);
  const adminSalesKpiTrendService = new AdminSalesKpiTrendService(saleRepo);
  const adminPayoutsKpiTrendService = new AdminPayoutsKpiTrendService(payoutRepository);
  const adminSubmissionsKpiTrendService = new AdminSubmissionsKpiTrendService(
    itemSubmissionRepository,
  );
  const adminSalesListSummaryService = new AdminSalesListSummaryService(
    saleRepo,
    lotRepo,
    new DrizzleAtgHammerReader(db),
  );
  const adminLotsListSummaryService = new AdminLotsListSummaryService(
    lotRepo,
    adminReviewTaskReader,
  );
  const adminSubmissionsSummaryReader = new DrizzleAdminSubmissionsSummaryReader(db);
  const adminSaleDetailMetricsService = new AdminSaleDetailMetricsService(
    lotRepo,
    saleRevenueSnapshotReader,
    adminDomainEventReader,
    new DrizzleExportJobRepository(db),
    repos.absenteeBidRepository,
  );
  const adminSaleOverviewKpiTrendService = new AdminSaleOverviewKpiTrendService(
    saleRepo,
    saleOverviewKpiTrendReader,
  );
  const adminSaleAttentionService = new AdminSaleAttentionService(
    repos.saleAttentionSignalsReader,
    legalEntityRepository,
    stripeConnectService,
  );
  const adminLotDetailMetricsService = new AdminLotDetailMetricsService(
    lotRepo,
    repoFactory.root.bid,
    repos.absenteeBidRepository,
  );
  const adminLotOverviewKpiTrendService = new AdminLotOverviewKpiTrendService(
    lotRepo,
    repoFactory.root.bid,
  );
  const adminLotAttentionService = new AdminLotAttentionService(
    lotRepo,
    adminReviewTaskRepository,
    legalEntityRepository,
    stripeConnectService,
  );

  const adminNavCountsService = new AdminNavCountsService(
    createAdminNavCountsDeps({
      saleroomLiveSessionCounter: repos.saleroomLiveSessionCounter,
      authority: createAdminNavCountsAuthorityPorts(adminBase),
      repoFactory,
      sales: saleRepo,
      conditionReportService,
      lotFulfilmentService,
      lotFulfilmentRepository,
      amlService,
      sourceOfFundsService,
      telephoneBidBookingService,
      collectionBookings: new DrizzleCollectionBookingRepository(db),
      failedJobs: failedJobReviewRepository,
      queueAges: new DrizzleAdminHomeQueueAgesReader(db),
      now: () => new Date(),
    }),
    cache,
    30,
  );

  const admin = attachAdminSatelliteServices(
    attachAdminDetailBoardServices(
      attachAdminDashboardMetrics(adminBase, {
        navCounts: adminNavCountsService,
        lotsKpiTrend: adminLotsKpiTrendService,
        lotsEndedKpiTrend: adminLotsEndedKpiTrendService,
        lotsLiveKpiTrend: adminLotsLiveKpiTrendService,
        lotsHammerKpiTrend: adminLotsHammerKpiTrendService,
        paymentsKpiTrend: adminPaymentsKpiTrendService,
        salesKpiTrend: adminSalesKpiTrendService,
        payoutsKpiTrend: adminPayoutsKpiTrendService,
        submissionsKpiTrend: adminSubmissionsKpiTrendService,
        salesListSummary: adminSalesListSummaryService,
        lotsListSummary: adminLotsListSummaryService,
        submissionsSummaryReader: adminSubmissionsSummaryReader,
      }),
      {
        saleDetailMetrics: adminSaleDetailMetricsService,
        saleOverviewKpiTrend: adminSaleOverviewKpiTrendService,
        saleAttention: adminSaleAttentionService,
        lotDetailMetrics: adminLotDetailMetricsService,
        lotOverviewKpiTrend: adminLotOverviewKpiTrendService,
        lotAttention: adminLotAttentionService,
      },
    ),
    {
      db,
      homeMetrics: new AdminHomeMetricsService(
        new DrizzleAdminHomeMetricsReader(
          db,
          DEPARTMENTS.map((d) => d.slug),
        ),
        cache,
      ),
      queueInspector: userMisc.queueAdmin.inspector,
      queueMutator: userMisc.queueAdmin.mutator,
      failedJobs: new AdminFailedJobsService({
        sources: [
          new BackgroundJobsSource({
            reader: failedJobReviewRepository,
            disposition: failedJobReviewRepository,
            retrier: userMisc.queueAdmin.mutator,
          }),
          new IntegrationDeliveriesSource({
            reader: integrationDeadLetterRepository,
            disposition: integrationDeadLetterRepository,
            deliveries: new DrizzleDomainEventDeliveryRepository(db),
            webhooks: integrationDeadLetterRepository,
          }),
          new AccountingDocumentsSource({
            browser: accounting.accountingBrowser,
            ...accounting.scope,
          }),
        ],
        audit: new DomainEventFailedJobAuditTrail(domainEventSink, adminDomainEventReader),
        actionsEnabled: env.FAILED_JOB_ACTIONS_ENABLED,
      }),
      adminMarketingEventsService: userMisc.adminMarketingEventsService,
      onsiteEventAdminService: catalog.onsiteEventAdminService,
      onsiteEventStaffCheckInService: catalog.onsiteEventStaffCheckInService,
    },
  );

  return { admin };
}
