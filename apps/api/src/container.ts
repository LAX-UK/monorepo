import { SITE_CONTACT_EMAIL } from "@auction/branding";
import { createDb } from "@auction/db";
import { XeroTokenSealer } from "@auction/db/xero-token-sealing";
import { DEPARTMENTS } from "@auction/domain";
import {
  DrizzleAdminDeliveriesReader,
  DrizzleAdminDomainEventReader,
  DrizzleAdminHomeQueueAgesReader,
  DrizzleAdminHomeTodayReader,
  DrizzleAdminSavedViewRepository,
  DrizzleBidCeilingSettingsStore,
  DrizzleBiddingExposureReader,
  DrizzleBuyerAgentAuthorisationRepository,
  DrizzleCollectionBookingRepository,
  DrizzleCollectionDeskFulfilment,
  DrizzleCollectionDeskReader,
  DrizzleCollectionLotFactsReader,
  DrizzleCollectionPlaceRepository,
  DrizzleCollectionSettingsRepository,
  DrizzleCollectionStorageRepository,
  DrizzleConsignmentInboxReader,
  DrizzleConsignmentMessageRepository,
  DrizzleConsignmentSavedReplyRepository,
  DrizzleConsignmentStaffDirectory,
  DrizzleConsignmentThreadFactsReader,
  DrizzleLaxAdminRolesRepository,
  DrizzleLaxAuctionsSubjectReader,
  DrizzleLaxAuctionsUseRepository,
  DrizzleLaxStaffAccessRepository,
  DrizzleLotViewerFactsReader,
  DrizzleOrganisationBiddingLimitRepository,
  DrizzlePartyDealRecordReader,
  DrizzlePaymentGroupFactsReader,
  DrizzleRecordPeopleReader,
  DrizzleStaffAccessReviewReader,
  DrizzleStaffDepartmentReader,
  DrizzleStaffNoticeRecipientReader,
  DrizzleStaffRoleAssignmentReader,
  DrizzleStaffRoster,
  DrizzleWatchlistReminderRepository,
} from "@auction/persistence/repositories";
import { BID_ADMIN_COMPANIES } from "@auction/types";
import { PartyDealRetentionHolds } from "./container/adapters/drizzle-data-request-deal-holds.js";
import { DrizzleDataRequestErasureHistory } from "./container/adapters/drizzle-data-request-erasure-history.js";
import { DrizzleHeldErasures } from "./container/adapters/drizzle-data-request-held-erasures.js";
import type { Container, ContainerComposedSlices } from "./container/container-slices.js";
import { createAdminServices } from "./container/create-admin-services.js";
import { createContainerAuthenticators } from "./container/create-auth.js";
import { createBidAuthority, createBiddingLimitGate } from "./container/create-bid-eligibility.js";
import { createBiddingRouteServices } from "./container/create-bidding-route-services.js";
import { createBiddingSaleroom } from "./container/create-bidding-saleroom.js";
import { createBuyerDefaultServices } from "./container/create-buyer-default-services.js";
import { createCatalogRouteServices } from "./container/create-catalog-route-services.js";
import { createCatalogServices } from "./container/create-catalog-services.js";
import { createComplianceMedia } from "./container/create-compliance-media.js";
import { createComplianceRouteServices } from "./container/create-compliance-route-services.js";
import { createConsignmentMessageServices } from "./container/create-consignment-message-services.js";
import { createCronServices } from "./container/create-cron-services.js";
import { createDealArtworkSearch } from "./container/create-deal-artwork-search.js";
import { createDealLockLinks } from "./container/create-deal-lock-links.js";
import { createDirectBankRefundServices } from "./container/create-direct-bank-refund-services.js";
import { createFinanceRouteServices } from "./container/create-finance-route-services.js";
import { createIdentityRouteServices } from "./container/create-identity-route-services.js";
import { createInfra } from "./container/create-infra.js";
import { createInventoryMoveServices } from "./container/create-inventory-move-services.js";
import { createLotLifecycle } from "./container/create-lot-lifecycle.js";
import {
  createEnquiryDraftTokens,
  createMarketingEnquiryServices,
} from "./container/create-marketing-enquiry-services.js";
import { createOrganisationAccessServices } from "./container/create-organisation-access-services.js";
import { createOrganisationBuyingServices } from "./container/create-organisation-buying-services.js";
import { createOrganisationHomeServices } from "./container/create-organisation-home-services.js";
import { createOrganisationMembershipServices } from "./container/create-organisation-membership-services.js";
import { createOrganisationSecurityServices } from "./container/create-organisation-security-services.js";
import { createOrganisationSellingServices } from "./container/create-organisation-selling-services.js";
import { createOrganisationTeamServices } from "./container/create-organisation-team-services.js";
import { createOrganisationWorkspaceServices } from "./container/create-organisation-workspace-services.js";
import { createPaymentsServices } from "./container/create-payments-services.js";
import { createPlatformCronRouteServices } from "./container/create-platform-cron-route-services.js";
import { createPlatformServices } from "./container/create-platform-services.js";
import { createPurchaseProblemDesk } from "./container/create-purchase-problem-desk.js";
import { createReofferServices } from "./container/create-reoffer-services.js";
import { createRepositories } from "./container/create-repositories.js";
import { createSellerProceedsServices } from "./container/create-seller-proceeds-services.js";
import { createSubmissionRouteServices } from "./container/create-submission-route-services.js";
import { createUserMiscServices } from "./container/create-user-misc-services.js";
import { createUserNotificationComposition } from "./container/create-user-notification-composition.js";
import { createUserRouteServices } from "./container/create-user-route-services.js";
import { usersFor } from "./container/transaction-bound-stores.js";
import type { Env } from "./env.js";
import { DrizzlePendingDeletionReader } from "./infrastructure/drizzle-pending-deletion.reader.js";
import { DrizzleSubjectUsageReader } from "./infrastructure/drizzle-subject-usage.reader.js";
import { reportHeldErasureNeedsStaff } from "./infrastructure/held-erasure-alert.js";
import { HttpIdentityDataRequestsClient } from "./infrastructure/http-identity-data-requests.client.js";
import { HttpIdentityIssuerClient } from "./infrastructure/http-identity-issuer.client.js";
import { IdentityAddressBookRepository } from "./infrastructure/identity-address-book.repository.js";
import { RateLimitedAtgPollThrottle } from "./infrastructure/rate-limited-atg-poll-throttle.js";
import { RedisIdempotencyStore } from "./infrastructure/redis-idempotency.store.js";
import { RedisOAuthAttributionStore } from "./infrastructure/redis-oauth-attribution.store.js";
import { StaffAdministratorDirectory } from "./infrastructure/staff-administrators.js";
import { StaffRoleChangeNotifier } from "./infrastructure/staff-role-change.notifier.js";
import { createZohoBooksNoticeAlerts } from "./infrastructure/zoho-books-notice-alerts.js";
import { createDbPoolErrorReporter } from "./lib/db-pool-error.js";
import { createBaseLogger } from "./lib/logger.js";
import { createAppLogger } from "./lib/logger.js";
import { AdminSavedViewService } from "./services/admin/admin-saved-view.service.js";
import { AdminStaffEmailChangeService } from "./services/admin/admin-staff-email-change.service.js";
import { AdminTwoFactorResetService } from "./services/admin/admin-two-factor-reset.service.js";
import { AtgAdminService } from "./services/admin/atg-admin.service.js";
import { AdminDataRequestsService } from "./services/admin/data-requests/admin-data-requests.service.js";
import { DomainEventDataRequestAuditTrail } from "./services/admin/data-requests/data-request-audit-trail.js";
import { AdminHomeSummaryService } from "./services/admin/home-summary/admin-home-summary.service.js";
import { AdminHomeTodayService } from "./services/admin/home-summary/admin-home-today.service.js";
import { createHomePersonCounters } from "./services/admin/home-summary/home-person-counters.js";
import { StaffAccessAdminService } from "./services/admin/staff-access-admin.service.js";
import { AuctionsBidderProfileService } from "./services/auctions-sign-in/auctions-bidder-profile.service.js";
import { ProfileAuctionsSignInAccounts } from "./services/auctions-sign-in/profile-accounts.adapter.js";
import { BidCeilingSettingsService } from "./services/bid-ceiling/bid-ceiling-settings.service.js";
import { OrganisationBiddingLimitsService } from "./services/bidding-limits/organisation-bidding-limits.service.js";
import { BidLimitRefusalNotifier } from "./services/bidding/bid-limit-refusal.notifier.js";
import { LotViewerStateService } from "./services/bidding/lot-viewer-state.service.js";
import {
  BidAuthorityQueryService,
  BuyerAgentAuthorisationService,
} from "./services/buyer-agents/buyer-agent-authorisation.service.js";
import { MyBuyerAgentAuthorisationsService } from "./services/buyer-agents/my-buyer-agent-authorisations.service.js";
import { CollectionDeskService } from "./services/collection-desk/collection-desk.service.js";
import { CollectionSettingsAdminService } from "./services/collection-settings/collection-settings.service.js";
import { CollectionStorageFollowUpService } from "./services/collection-storage/collection-storage-follow-up.service.js";
import { CollectionStorageAdminService } from "./services/collection-storage/collection-storage.service.js";
import { AdminDeliveriesService } from "./services/deliveries/admin-deliveries.service.js";
import { LaxAuctionsSignInService } from "./services/lax-auctions/lax-auctions-sign-in.service.js";
import { EnsurePersonalLegalEntityService } from "./services/legal-entity/ensure-personal-legal-entity.service.js";
import { NotificationAccountMuteService } from "./services/notifications/notification-account-mute.service.js";
import { EmailPurchaseProblemNotices } from "./services/purchase-problems/purchase-problem-notices.js";
import { SaleEndRoomCloser } from "./services/saleroom/sale-end-room-closer.service.js";
import { TwoFactorPolicyService } from "./services/security/two-factor-policy.service.js";
import { SessionRevocationService } from "./services/session-revocation.service.js";
import { StaffStepUpService } from "./services/staff-step-up.service.js";
import { LaxAdminRolesService } from "./services/staff/lax-admin-roles.service.js";
import { StaffRoleAssignmentService } from "./services/staff/staff-role-assignment.service.js";
import { StaffRolesAdminService } from "./services/staff/staff-roles-admin.service.js";
import { SubmissionAccessGuard } from "./services/submission/submission-access-guard.js";
import { createBidSubjectExportService } from "./subject-export/create-bid-subject-export-categories.js";
import { SubjectExportFileSigner } from "./subject-export/subject-export-file-signer.js";

export type { Container, ContainerComposedSlices };

export function createContainer(env: Env): Container {
  const db = createDb(
    env.DATABASE_URL_API ?? env.DATABASE_URL,
    createDbPoolErrorReporter(createBaseLogger(env)),
  );
  const infra = createInfra(env, db);
  // Parsed once: the sign-in route and the Bid admin summary must read the same start.
  const laxAuctionsRecordingFrom = env.LAX_AUCTIONS_RECORDING_FROM
    ? new Date(env.LAX_AUCTIONS_RECORDING_FROM)
    : null;
  const oauthAttributionStore = new RedisOAuthAttributionStore(infra.redis);
  const identityIssuer = new HttpIdentityIssuerClient({
    issuerBaseUrl: env.OIDC_INTERNAL_BASE_URL ?? env.OIDC_ISSUER_URL,
    defaultOrigin: env.WEB_ORIGIN,
    ...(env.IDENTITY_MACHINE_CLIENT_ID ? { machineClientId: env.IDENTITY_MACHINE_CLIENT_ID } : {}),
    ...(env.IDENTITY_MACHINE_CLIENT_SECRET
      ? { machineClientSecret: env.IDENTITY_MACHINE_CLIENT_SECRET }
      : {}),
    ...(env.IDENTITY_STAFF_EMAIL_CHANGE_CLIENT_ID
      ? { staffEmailChangeClientId: env.IDENTITY_STAFF_EMAIL_CHANGE_CLIENT_ID }
      : {}),
    ...(env.IDENTITY_STAFF_EMAIL_CHANGE_CLIENT_SECRET
      ? { staffEmailChangeClientSecret: env.IDENTITY_STAFF_EMAIL_CHANGE_CLIENT_SECRET }
      : {}),
  });
  const sessionRevocation = new SessionRevocationService(identityIssuer);
  const subjectUsageReader = new DrizzleSubjectUsageReader(db);
  const ensurePersonalLegalEntityService = new EnsurePersonalLegalEntityService(db);
  const { authenticator, portfolioReadAuthenticator } = createContainerAuthenticators({ env, db });

  const repos = createRepositories(
    db,
    identityIssuer,
    env.XERO_TOKEN_DEK_KEY
      ? XeroTokenSealer.fromKey(env.XERO_TOKEN_DEK_KEY)
      : XeroTokenSealer.unavailable(),
  );
  if (env.ADDRESS_BOOK_SOURCE === "identity") {
    repos.addressRepo = new IdentityAddressBookRepository(
      identityIssuer,
      repos.addressRepo,
      async (userId) => (await identityIssuer.readSubject(userId))?.name ?? null,
      createAppLogger(env),
    );
  }

  const userNotification = createUserNotificationComposition(repos);

  const platform = createPlatformServices({
    env,
    db,
    infra,
    repos,
    identitySubjects: identityIssuer,
  });
  const lotLifecycle = createLotLifecycle({ db, infra, repos, platform });
  const complianceMedia = createComplianceMedia({ env, db, infra, repos, platform });
  const catalog = createCatalogServices({
    env,
    db,
    identitySecurity: identityIssuer,
    infra,
    repos,
    platform,
    lotLifecycle,
    complianceMedia,
  });
  const payments = createPaymentsServices({
    env,
    db,
    infra,
    repos,
    platform,
    complianceMedia,
    catalog,
  });
  const biddingSaleroom = createBiddingSaleroom({
    env,
    db,
    infra,
    repos,
    platform,
    lotLifecycle,
    complianceMedia,
    catalog,
    adminMetricsService: payments.adminMetricsService,
  });
  const laxAdminRoles = new DrizzleLaxAdminRolesRepository(db);
  const userMisc = createUserMiscServices({
    env,
    db,
    laxAdminRoles,
    identityIssuer,
    ensurePersonalLegalEntityService,
    infra,
    repos,
    platform,
    complianceMedia,
    catalog,
    payments,
    sessions: sessionRevocation,
  });
  /** LAX Auctions sign-in reads and saves the bidder through the one profile service. */
  const auctionsSignInAccounts = new ProfileAuctionsSignInAccounts(userMisc.profileService);
  const cron = createCronServices({
    env,
    db,
    infra,
    repos,
    platform,
    payments,
    catalog,
    lotLifecycle,
    biddingSaleroom,
    complianceMedia,
  });
  const buyerDefault = createBuyerDefaultServices({
    env,
    db,
    infra,
    repos,
    platform,
    catalog,
    payments,
    sessions: sessionRevocation,
  });
  const enquiryDrafts = createEnquiryDraftTokens(env);
  // One step-up guard for the admin app and the shared routes staff also use (exports).
  const staffStepUp = new StaffStepUpService(identityIssuer, {
    maxAgeSeconds: env.STAFF_STEP_UP_MAX_AGE_SECONDS,
  });
  const compliance = createComplianceRouteServices({
    staffStepUp,
    db,
    transactionRunner: platform.transactionRunner,
    legalEntityRepository: repos.legalEntityRepository,
    domainEventSink: platform.domainEventSink,
    kycService: complianceMedia.kycService,
    amlService: complianceMedia.amlService,
    stripeConnectService: platform.stripeConnectService,
    marketingEventService: complianceMedia.marketingEventService,
    sourceOfFundsDocumentCollectionService: complianceMedia.sourceOfFundsDocumentCollectionService,
    uploadService: complianceMedia.uploadService,
    exportService: complianceMedia.exportService,
    lotDocumentService: complianceMedia.lotDocumentService,
    saleDocumentService: complianceMedia.saleDocumentService,
    storageDriver: env.STORAGE_DRIVER,
    enquiryDrafts,
  });
  const finance = createFinanceRouteServices({
    redis: infra.redis,
    legalEntityRepository: repos.legalEntityRepository,
    payoutRepository: repos.payoutRepository,
    payoutStatementQueue: infra.payoutStatementQueue,
    paymentAdminService: payments.paymentAdminService,
    paymentBuyerService: payments.paymentBuyerService,
    buyerComplianceHttp: compliance.buyerComplianceHttp,
    lotFulfilmentBuyerService: payments.lotFulfilmentService,
    marketingEventService: complianceMedia.marketingEventService,
    attributionStore: complianceMedia.attributionStore,
    marketingAttributionEnabled: complianceMedia.marketingAttributionEnabled,
    sourceOfFundsDocumentCollectionService: complianceMedia.sourceOfFundsDocumentCollectionService,
    dealPayoutSettler: payments.privateSaleDeals.payoutSettlement,
    privateSaleDealParties: payments.privateSaleDeals.parties,
    settlementCronService: cron.settlementCronService,
    paymentMaintenanceCronService: cron.paymentMaintenanceCronService,
    accountingReplayCronService: cron.accountingReplayCronService,
    stripeWebhookVerifier: infra.stripeWebhookVerifier,
    stripeConnectService: platform.stripeConnectService,
    stripePaymentWebhookService: payments.stripePaymentWebhookService,
    payoutSellerService: platform.payoutSellerService,
    env,
    xeroWebhookEventRepository: repos.xeroWebhookEventRepository,
    accountingProvider: payments.accountingProvider,
    webhookEventRepository: repos.webhookEventRepository,
    webhookEventsProducer: infra.webhookEventsProducer,
    zohoBooksNoticeAlerts: createZohoBooksNoticeAlerts(createAppLogger(env)),
  });
  const staffNoticeRecipients = new DrizzleStaffNoticeRecipientReader(db);
  const staffAdministrators = new StaffAdministratorDirectory(staffNoticeRecipients, laxAdminRoles);
  const watchlistReminders = new DrizzleWatchlistReminderRepository(db);
  const consignmentMessages = createConsignmentMessageServices({
    messages: new DrizzleConsignmentMessageRepository(db),
    inbox: new DrizzleConsignmentInboxReader(db),
    facts: new DrizzleConsignmentThreadFactsReader(db),
    savedReplies: new DrizzleConsignmentSavedReplyRepository(db),
    staff: new DrizzleConsignmentStaffDirectory(db),
    dispatcher: platform.notificationDispatcher,
    recipients: repos.legalEntityNotificationRecipients,
    storage: infra.objectStorage,
    media: complianceMedia.mediaUrlResolver,
    events: platform.domainEventSink,
    bullConnection: infra.bullConnection,
  });
  const platformCron = createPlatformCronRouteServices({
    redis: infra.redis,
    lifecycleCronService: cron.lifecycleCronService,
    hygieneCronService: cron.hygieneCronService,
    staffRoster: repos.staffRoster,
    laxAdminRoleExpiry: laxAdminRoles,
    staffNoticeRecipients,
    staffAdministrators,
    notificationDispatcher: platform.notificationDispatcher,
    emailService: infra.emailService,
    webOrigin: env.WEB_ORIGIN,
    watchlistReminders,
    consignmentThreadSweep: consignmentMessages.sweep,
    paymentReminders: buyerDefault.paymentReminders,
    dealSettlementFollowUps: payments.privateSaleDeals.settlementFollowUps,
    stripeRefundReconcile: payments.stripeRefundReconcile,
    partnerClosingTodayEmails: platform.partnerClosingTodayEmails,
  });
  const catalogRoutes = createCatalogRouteServices({
    saleService: catalog.saleService,
    saleSoftDeleteService: catalog.saleSoftDeleteService,
    saleStatusTransitionService: catalog.saleStatusTransitionService,
    lotService: catalog.lotService,
    lotSoftDeleteService: catalog.lotSoftDeleteService,
    mediaUrlResolver: complianceMedia.mediaUrlResolver,
    mediaAssetEnricher: complianceMedia.mediaAssetEnricher,
    db,
    objectStorage: infra.objectStorage,
    cachedCatalogueListService: platform.cachedCatalogueListService,
    lotLifecycleQueryService: catalog.lotLifecycleQueryService,
    stripeConnectService: platform.stripeConnectService,
    legalEntityRepository: repos.legalEntityRepository,
    invoicedSalePriceReader: repos.invoicedSalePriceReader,
    saleListReadService: catalog.saleListReadService,
    lotStaffReadService: catalog.lotStaffReadService,
    saleResultsSummaryService: catalog.saleResultsSummaryService,
    repoFactory: repos.repoFactory,
    saleroomService: biddingSaleroom.saleroomService,
    saleEndRoomCloser: new SaleEndRoomCloser(biddingSaleroom.saleroomService, createAppLogger(env)),
    saleBiddersService: catalog.saleBiddersService,
    categoryService: catalog.categoryService,
    pressArchiveReadService: catalog.pressArchiveReadService,
    saleFollowService: catalog.saleFollowService,
    artistRegistryService: platform.artistRegistryService,
    artistProfileService: catalog.artistProfileService,
    artistDeleteService: catalog.artistDeleteService,
    venueService: catalog.venueService,
  });
  const submissionRoutes = createSubmissionRouteServices({
    itemSubmissionSellerApi: catalog.itemSubmissionSellerApi,
    itemSubmissionAdminApi: catalog.itemSubmissionAdminApi,
    submissionDocumentService: complianceMedia.submissionDocumentService,
    consignmentAgreementService: catalog.consignmentAgreementService,
    submissionAccess: new SubmissionAccessGuard(repos.itemSubmissionRepository),
    consignmentAfterSaleHttp: catalog.consignmentAfterSaleHttp,
    recordPeople: new DrizzleRecordPeopleReader(db),
    consignmentMessages,
  });
  const admin = createAdminServices({
    env,
    db,
    infra,
    repos,
    platform,
    complianceMedia,
    catalog,
    payments,
    bidding: biddingSaleroom,
    userMisc,
    buyerDefaultService: buyerDefault.buyerDefaultService,
    payoutStatementApplication: finance.payoutStatement,
    laxAuctionsRecordingFrom,
  });

  const twoFactorPolicy = new TwoFactorPolicyService({
    identity: identityIssuer,
    members: repos.legalEntityMemberRepository,
    audit: platform.authAuditPublisher,
    log: createAppLogger(env),
  });
  const twoFactorReset = new AdminTwoFactorResetService({
    identity: identityIssuer,
    users: repos.adminUserReader,
    laxAdminRoles,
    audit: platform.authAuditPublisher,
  });
  const staffEmailChange = new AdminStaffEmailChangeService({
    identity: identityIssuer,
    users: repos.adminUserReader,
    kyc: repos.adminUserKycReader,
    laxAdminRoles,
    audit: platform.authAuditPublisher,
  });
  const staffAccess = new StaffAccessAdminService({
    access: new DrizzleLaxStaffAccessRepository(db),
    users: repos.adminUserReader,
    identity: identityIssuer,
  });

  const staffRoles = new StaffRolesAdminService({
    changes: new StaffRoleAssignmentService(new DrizzleStaffRoster(db)),
    roles: new DrizzleStaffRoleAssignmentReader(db),
    users: repos.adminUserReader,
    review: new DrizzleStaffAccessReviewReader(db),
    laxAdminRoles,
    identity: identityIssuer,
  });
  const laxAdminRoleChanges = new LaxAdminRolesService({
    roles: laxAdminRoles,
    requests: laxAdminRoles,
    users: repos.adminUserReader,
    notifier: new StaffRoleChangeNotifier(
      staffNoticeRecipients,
      staffAdministrators,
      platform.notificationDispatcher,
      infra.emailService,
      env.WEB_ORIGIN,
    ),
  });

  const lotViewerState = new LotViewerStateService({
    facts: new DrizzleLotViewerFactsReader(db),
    bidAuthority: createBidAuthority(db),
    limitGate: createBiddingLimitGate(db),
  });

  const savedViews = new AdminSavedViewService(new DrizzleAdminSavedViewRepository(db));
  const buyerAgentAuthorisationRepository = new DrizzleBuyerAgentAuthorisationRepository(db);

  const buyerAgentAuthorisations = new BuyerAgentAuthorisationService({
    directory: buyerAgentAuthorisationRepository,
    writer: buyerAgentAuthorisationRepository,
    members: repos.legalEntityMemberRepository,
    sales: repos.saleRepo,
    events: platform.domainEventSink,
  });
  const buyerAgents = {
    authorisations: buyerAgentAuthorisations,
    bidAuthority: new BidAuthorityQueryService(catalog.bidAuthority),
    limits: new OrganisationBiddingLimitsService({
      limits: new DrizzleOrganisationBiddingLimitRepository(db),
      exposure: new DrizzleBiddingExposureReader(db),
      authorisations: buyerAgentAuthorisationRepository,
      events: platform.domainEventSink,
    }),
    mine: new MyBuyerAgentAuthorisationsService({
      directory: buyerAgentAuthorisationRepository,
      sales: repos.saleRepo,
      registrations: repos.saleRegistrationRepository,
    }),
  };
  const organisationMembership = createOrganisationMembershipServices({ db });
  const organisationHome = createOrganisationHomeServices({ db });
  const purchaseProblemNotices = new EmailPurchaseProblemNotices({
    usersFor,
    email: infra.emailOutbox,
    webOrigin: env.WEB_ORIGIN,
    contactEmail: SITE_CONTACT_EMAIL,
  });
  const organisationBuying = createOrganisationBuyingServices({
    db,
    log: createBaseLogger(env),
    env,
    lots: repos.lotRepo,
    sales: repos.saleRepo,
    storage: infra.objectStorage,
    accounts: repos.legalEntityRepository,
    onboarding: userMisc.accountOnboardingGate,
    transactionRunner: platform.transactionRunner,
    events: platform.domainEventSink,
    purchaseProblemNotices,
    notificationDispatcher: platform.notificationDispatcher,
    notificationFactory: platform.notificationFactory,
    payments: {
      tierLimits: payments.paymentTierPolicy.limitsSnapshot,
      compliance: payments.settlementCompliancePolicy,
      eligibility: payments.paymentEligibility,
      groupCheckout: payments.paymentGroupCheckout,
      groupGateway: payments.paymentGroupGateway,
      invoices: payments.bidInvoices,
      refunds: repos.paymentRefundRepository,
      pricing: payments.invoiceRaiser,
      invoiceInitiation: payments.lotInvoiceInitiationService,
    },
  });
  const marketingEnquiries = createMarketingEnquiryServices({
    db,
    env,
    email: infra.emailService,
    emailOutbox: infra.emailOutbox,
    rateLimitStore: infra.rateLimitStore,
    memberships: repos.legalEntityRepository,
    transactionRunner: platform.transactionRunner,
    events: platform.domainEventSink,
    drafts: enquiryDrafts,
    history: new DrizzleAdminDomainEventReader(db, BID_ADMIN_COMPANIES),
    storage: infra.objectStorage,
  });
  const organisationNames = {
    nameOf: async (id: string) =>
      (await repos.legalEntityRepository.findById(id))?.displayName ?? null,
  };
  const organisationSecurity = createOrganisationSecurityServices({
    redis: infra.redis,
    members: repos.legalEntityMemberRepository,
    identity: identityIssuer,
    email: infra.emailService,
    events: platform.domainEventSink,
    organisations: organisationNames,
    webOrigin: env.WEB_ORIGIN,
  });
  const bidRefusals = new BidLimitRefusalNotifier({
    dispatcher: platform.notificationDispatcher,
    recipients: repos.legalEntityNotificationRecipients,
    lots: { titleOf: async (id) => (await repos.lotRepo.findById(id))?.title ?? null },
    people: {
      nameOf: async (userId) => (await repos.profileRepo.getProfile(userId))?.name ?? null,
    },
    organisations: organisationNames,
  });
  const organisationAccess = createOrganisationAccessServices({
    db,
    memberManagement: platform.memberManagementService,
    recipients: repos.legalEntityNotificationRecipients,
    notificationDispatcher: platform.notificationDispatcher,
    notificationFactory: platform.notificationFactory,
    events: platform.domainEventSink,
    organisations: organisationNames,
  });
  const organisationSelling = createOrganisationSellingServices({
    db,
    submissionAccess: new SubmissionAccessGuard(repos.itemSubmissionRepository),
    onPayoutTotalsMismatch: (report) =>
      createBaseLogger(env).warn(report, "payout totals differ from payout lines"),
  });
  const reoffer = createReofferServices({ db, platform, repos, payments });
  const directBankRefund = createDirectBankRefundServices({ db, env, platform });
  const sellerProceeds = createSellerProceedsServices({
    db,
    platform,
    storage: infra.objectStorage,
  });
  const organisationWorkspace = createOrganisationWorkspaceServices({
    db,
    legalEntities: repos.legalEntityRepository,
    connectEnforced: () => platform.stripeConnectService.isConfigured(),
    buyerAgentAuthorisations: buyerAgents.mine,
    log: createBaseLogger(env),
  });
  const appLog = createAppLogger(env);
  const organisationTeam = createOrganisationTeamServices({
    db,
    events: platform.domainEventSink,
    payouts: repos.payoutRepository,
    connect: repos.legalEntityConnectReader,
    stripeClientFactory: infra.stripeClientFactory,
    useSamplePayoutProvider:
      env.APP_ENV === "development" && infra.stripeClientFactory.get() === null,
    members: repos.legalEntityMemberRepository,
    identity: identityIssuer,
    log: appLog,
  });

  const bidCeilings = new BidCeilingSettingsService({
    store: new DrizzleBidCeilingSettingsStore(db),
    events: platform.domainEventSink,
  });

  const collectionSettingsRepository = new DrizzleCollectionSettingsRepository(db);
  const collectionSettings = new CollectionSettingsAdminService({
    settings: collectionSettingsRepository,
    bookings: new DrizzleCollectionBookingRepository(db),
    events: platform.domainEventSink,
    now: () => new Date(),
  });

  const collectionStorageRepository = new DrizzleCollectionStorageRepository(db);
  const collectionStorage = new CollectionStorageAdminService({
    storage: collectionStorageRepository,
    places: collectionSettingsRepository,
    now: () => new Date(),
  });
  const collectionStorageFollowUp = new CollectionStorageFollowUpService({
    storage: collectionStorageRepository,
    places: collectionSettingsRepository,
    now: () => new Date(),
    log: (message, detail) => appLog.error(detail, message),
  });

  const collectionBookings = new DrizzleCollectionBookingRepository(db);
  const collectionDesk = new CollectionDeskService({
    places: new DrizzleCollectionPlaceRepository(db),
    bookings: collectionBookings,
    desk: new DrizzleCollectionDeskReader(db),
    facts: new DrizzleCollectionLotFactsReader(db),
    fulfilment: new DrizzleCollectionDeskFulfilment(),
    events: platform.domainEventSink,
    now: () => new Date(),
  });

  const atg = new AtgAdminService(
    repos.atgLinkReader,
    repos.atgSaleSettingsWriter,
    repos.atgSaleLinkWriter,
    repos.atgSaleroomLinkWriter,
    infra.atgSyncQueue,
    env.ATG_WHITE_LABEL_BASE_URL ?? null,
    appLog,
    () => new Date(),
    new RateLimitedAtgPollThrottle(infra.rateLimitStore),
  );

  const inventoryMoves = createInventoryMoveServices({
    db,
    env,
    lots: catalog.lotService,
    artists: platform.artistRegistryService,
    resolveHouseSellerLegalEntityId: catalog.resolvePlatformCatalogLegalEntityId,
  });

  const adminPurchaseProblems = createPurchaseProblemDesk({
    db,
    transactionRunner: platform.transactionRunner,
    events: platform.domainEventSink,
    notices: purchaseProblemNotices,
  });

  const adminDataRequests = new AdminDataRequestsService({
    identity: new HttpIdentityDataRequestsClient({
      issuerBaseUrl: env.OIDC_INTERNAL_BASE_URL ?? env.OIDC_ISSUER_URL,
      clientId: env.IDENTITY_DATA_REQUESTS_CLIENT_ID,
      clientSecret: env.IDENTITY_DATA_REQUESTS_CLIENT_SECRET,
    }),
    audit: new DomainEventDataRequestAuditTrail(platform.domainEventSink),
    enquiryErasure: marketingEnquiries.erasure,
    erasureHistory: new DrizzleDataRequestErasureHistory(db),
    heldErasures: new DrizzleHeldErasures(db),
    onNeedsStaff: reportHeldErasureNeedsStaff,
    dealHolds: new PartyDealRetentionHolds(
      new DrizzlePartyDealRecordReader(db),
      env.PRIVATE_SALE_RECORD_RETENTION_YEARS,
    ),
    accounts: {
      findByEmail: async (email) => {
        const subject = await identityIssuer.findSubjectByEmail(email);
        if (!subject) return null;
        return {
          subjectId: subject.id,
          name: subject.name,
          status: subject.identityDisabledAt ? "disabled" : "active",
        };
      },
    },
  });

  const adminDeliveries = new AdminDeliveriesService(new DrizzleAdminDeliveriesReader(db));

  // The Bid admin home reads the very counters the menu badges are drawn from.
  const homeSummary = new AdminHomeSummaryService({
    counters: {
      navCounts: () => admin.admin.navCounts.getNavCounts(),
      dataRequests: () => adminDataRequests.summary(),
      deliveriesWaiting: async () => (await adminDeliveries.summary()).waitingCount,
      purchaseProblemsOpen: () => adminPurchaseProblems.openCount(),
      ...createHomePersonCounters({
        inbox: consignmentMessages.inboxQueries,
        enquiries: marketingEnquiries.desk,
        privateSales: payments.privateSaleDeals.desk,
      }),
    },
    ages: new DrizzleAdminHomeQueueAgesReader(db),
    workItems: admin.admin.workItems,
    departments: new DrizzleStaffDepartmentReader(db),
  });
  const departmentLabels = new Map<string, string>(DEPARTMENTS.map((d) => [d.slug, d.label]));
  const homeToday = new AdminHomeTodayService({
    log: createAppLogger(env),
    reader: new DrizzleAdminHomeTodayReader(
      db,
      DEPARTMENTS.map((d) => d.slug),
    ),
    departmentName: (slug) => (slug ? (departmentLabels.get(slug) ?? null) : null),
    dataRequestsDue: async (dateKey) => {
      // Open requests come earliest-due first, so read on only while a page can still hold today's.
      const due: { reference: string }[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 4; page += 1) {
        const list = await adminDataRequests.list({
          view: "open",
          sort: "due",
          ...(cursor ? { cursor } : {}),
        });
        for (const item of list.items) {
          if (item.dueOn === dateKey) due.push({ reference: item.reference });
        }
        const last = list.items.at(-1)?.dueOn ?? null;
        if (!list.nextCursor || (last !== null && last > dateKey)) break;
        cursor = list.nextCursor;
      }
      return due;
    },
  });

  return {
    env,
    db,
    inventoryMoves,
    sessionRevocation,
    redis: infra.redis,
    rateLimitStore: infra.rateLimitStore,
    vapidPublicKey: env.VAPID_PUBLIC_KEY ?? null,
    authenticator,
    portfolioReadAuthenticator,
    identityIssuer,
    subjectUsageReader,
    oauthAttributionStore,
    authOAuthAccountReader: identityIssuer,
    repoFactory: repos.repoFactory,
    lotService: catalog.lotService,
    conditionReportService: catalog.conditionReportService,
    saleService: catalog.saleService,
    saleListReadService: catalog.saleListReadService,
    lotStaffReadService: catalog.lotStaffReadService,
    saleResultsSummaryService: catalog.saleResultsSummaryService,
    pressArchiveReadService: catalog.pressArchiveReadService,
    saleSoftDeleteService: catalog.saleSoftDeleteService,
    lotSoftDeleteService: catalog.lotSoftDeleteService,
    saleFollowService: catalog.saleFollowService,
    saleBiddersService: catalog.saleBiddersService,
    saleRegistrationService: biddingSaleroom.saleRegistrationService,
    lotLifecycleService: lotLifecycle.lotLifecycleService,
    lotLifecycleQueryService: catalog.lotLifecycleQueryService,
    lotTransitionOrchestrator: catalog.lotTransitionOrchestrator,
    adminLotBrowseService: catalog.adminLotBrowseService,
    absenteeBidService: biddingSaleroom.absenteeBidService,
    telephoneBidBookingService: catalog.telephoneBidBookingService,
    paddleService: catalog.paddleService,
    saleroomCheckInService: catalog.saleroomCheckInService,
    onsiteEventPublicRsvpService: catalog.onsiteEventPublicRsvpService,
    onsiteEventAdminService: catalog.onsiteEventAdminService,
    onsiteEventPassService: catalog.onsiteEventPassService,
    onsiteEventStaffCheckInService: catalog.onsiteEventStaffCheckInService,
    adminSaleOperationsSnapshotService: biddingSaleroom.adminSaleOperationsSnapshotService,
    saleroomService: biddingSaleroom.saleroomService,
    displayPairingService: biddingSaleroom.displayPairingService,
    displayOverlayService: biddingSaleroom.displayOverlayService,
    displaySnapshotReader: biddingSaleroom.displaySnapshotReader,
    saleroomOnBlockPolicy: biddingSaleroom.saleroomOnBlockPolicy,
    lotFulfilmentService: payments.lotFulfilmentService,
    saleLifecycleService: lotLifecycle.saleLifecycleService,
    lotJobScheduler: catalog.lotJobScheduler,
    consignmentReply: consignmentMessages.replyRuntime,
    saleStatusTransitionService: catalog.saleStatusTransitionService,
    bidService: biddingSaleroom.bidService,
    autoBidService: biddingSaleroom.autoBidService,
    categoryService: catalog.categoryService,
    venueService: catalog.venueService,
    resolvePlatformCatalogLegalEntityId: catalog.resolvePlatformCatalogLegalEntityId,
    artistProfileService: catalog.artistProfileService,
    artistDeleteService: catalog.artistDeleteService,
    dashboardQueryService: catalog.dashboardQueryService,
    userDashboardReadService: userMisc.userDashboardReadService,
    cachedCatalogueListService: platform.cachedCatalogueListService,
    notificationQueryService: userNotification.notificationQueryService,
    lotInvoiceInitiationService: payments.lotInvoiceInitiationService,
    qrCodeService: catalog.qrCodeService,
    qrCodeAnalytics: catalog.qrCodeAnalytics,
    paymentRefundReconcileService: platform.paymentRefundReconcileService,
    accountingProvider: payments.accountingProvider,
    invoiceAddressingService: platform.invoiceAddressingService,
    xeroPayoutBillWriter: payments.xeroPayoutBillWriter,
    xeroPaymentRecorder: payments.xeroPaymentRecorder,
    xeroOAuthService: payments.xeroOAuthService,
    xeroWebhookEventRepository: repos.xeroWebhookEventRepository,
    userService: userMisc.userService,
    watchlistService: userMisc.watchlistService,
    savedSearchService: userMisc.savedSearchService,
    newsletterSignupService: userMisc.newsletterSignupService,
    alertEngine: userMisc.alertEngine,
    marketingEnquiryService: marketingEnquiries.intake,
    enquiryInboundReplies: marketingEnquiries.inboundReplies,
    enquiryDraftTokens: marketingEnquiries.drafts,
    enquirySubmission: marketingEnquiries.submission,
    enquirableLots: marketingEnquiries.lots,
    enquirerOrganisations: marketingEnquiries.organisations,
    webhookEventRepository: repos.webhookEventRepository,
    artistWatchlistService: userMisc.artistWatchlistService,
    notificationService: platform.notificationService,
    notificationPreferenceRepository: repos.notificationPreferenceRepository,
    uiPreferenceRepository: repos.uiPreferenceRepository,
    uiPreferenceService: platform.uiPreferenceService,
    pushSubscriptionRepository: repos.pushSubscriptionRepository,
    notificationDispatcher: platform.notificationDispatcher,
    notificationOutboxProcessor: platform.notificationOutboxProcessor,
    notificationFactory: platform.notificationFactory,
    emailService: infra.emailService,
    emailObservabilityRepository: repos.emailObservabilityRepository,
    userSuspensionChecker: platform.cachedUserSuspensionChecker,
    pendingDeletionReader: new DrizzlePendingDeletionReader(db),
    userSuspensionCacheInvalidator: platform.cachedUserSuspensionChecker,
    accountOnboardingService: userMisc.accountOnboardingService,
    accountOnboardingGate: userMisc.accountOnboardingGate,
    invitationService: userMisc.invitationService,
    invitationRepository: userMisc.invitationRepository,
    profileService: userMisc.profileService,
    addressService: userMisc.addressService,
    staffInvitationAccept: userMisc.staffInvitationAccept,
    domainEventSink: platform.domainEventSink,
    transactionRunner: platform.transactionRunner,
    authAuditPublisher: platform.authAuditPublisher,
    legalEntityLifecycleAdminService: platform.legalEntityLifecycleAdminService,
    legalEntityDocumentAdminService: complianceMedia.legalEntityDocumentAdminService,
    impersonationAuditService: platform.impersonationAuditService,
    impersonationSessionService: platform.impersonationSessionService,
    legalEntityAccessService: platform.legalEntityAccessService,
    requireLegalEntityContext: platform.requireLegalEntityContext,
    requireSubmissionsLegalEntityContext: userMisc.requireSubmissionsLegalEntityContext,
    adminUserService: userMisc.adminUserService,
    adminPaymentListQueryService: userMisc.adminPaymentListQueryService,
    adminMetricsService: payments.adminMetricsService,
    attentionFeedReader: repos.attentionFeedReader,
    httpErrorHandler: userMisc.httpErrorHandler,
    itemSubmissionRepository: repos.itemSubmissionRepository,
    itemSubmissionService: catalog.itemSubmissionService,
    itemSubmissionSellerApi: catalog.itemSubmissionSellerApi,
    itemSubmissionAdminApi: catalog.itemSubmissionAdminApi,
    consignmentAgreementService: catalog.consignmentAgreementService,
    consignmentAfterSaleHttp: catalog.consignmentAfterSaleHttp,
    legalEntityRepository: repos.legalEntityRepository,
    personalLegalEntityResolver: userMisc.personalLegalEntityResolver,
    legalEntityNotificationRecipients: repos.legalEntityNotificationRecipients,
    kycRepository: repos.kycRepository,
    kycService: complianceMedia.kycService,
    amlService: complianceMedia.amlService,
    sourceOfFundsService: complianceMedia.sourceOfFundsService,
    adminSourceOfFundsQueryService: complianceMedia.adminSourceOfFundsQueryService,
    sourceOfFundsDocumentCollectionService: complianceMedia.sourceOfFundsDocumentCollectionService,
    sourceOfFundsDocumentReviewService: complianceMedia.sourceOfFundsDocumentReviewService,
    organizationOnboardingService: platform.organizationOnboardingService,
    orgModuleGate: userMisc.orgModuleGate,
    organizationOnboardingFlowService: platform.organizationOnboardingFlowService,
    artistRegistryService: platform.artistRegistryService,
    stripeConnectService: platform.stripeConnectService,
    payoutSender: platform.payoutSender,
    memberManagementService: platform.memberManagementService,
    pendingInvitationsReader: repos.pendingInvitationsReader,
    invitationLifecycleService: platform.invitationLifecycleService,
    transactionalMailer: platform.transactionalMailer,
    payoutRepository: repos.payoutRepository,
    payoutService: platform.payoutService,
    payoutSellerService: platform.payoutSellerService,
    payoutAdminService: platform.payoutAdminService,
    payoutSettlementService: platform.payoutSettlementService,
    payoutMaintenanceService: platform.payoutMaintenanceService,
    objectStorage: infra.objectStorage,
    mediaUrlResolver: complianceMedia.mediaUrlResolver,
    mediaAssetEnricher: complianceMedia.mediaAssetEnricher,
    uploadService: complianceMedia.uploadService,
    lotDocumentService: complianceMedia.lotDocumentService,
    saleDocumentService: complianceMedia.saleDocumentService,
    submissionDocumentService: complianceMedia.submissionDocumentService,
    uploadValidationQueue: infra.uploadValidationQueue,
    imageCleanupQueue: infra.imageCleanupQueue,
    marketingSyncQueue: infra.marketingSyncQueue,
    payoutStatementQueue: infra.payoutStatementQueue,
    dataExportQueue: infra.dataExportQueue,
    exportService: complianceMedia.exportService,
    legalEntityArchiveQueue: infra.legalEntityArchiveQueue,
    stripeClientFactory: infra.stripeClientFactory,
    stripeWebhookVerifier: infra.stripeWebhookVerifier,
    marketingEventService: complianceMedia.marketingEventService,
    clickIdStore: complianceMedia.clickIdStore,
    attributionStore: complianceMedia.attributionStore,
    marketingAttributionEnabled: complianceMedia.marketingAttributionEnabled,
    marketingConsentRecorder: complianceMedia.marketingConsentRecorder,
    postmarkWebhookService: userMisc.postmarkWebhookService,
    zohoArtworkNoticeService: cron.zohoArtworkNoticeService,
    zohoQcNoticeService: cron.zohoQcNoticeService,
    zohoPrintProductNoticeService: cron.zohoPrintProductNoticeService,
    accountDeletionEligibilityService: cron.accountDeletionEligibilityService,
    auctionsBidderProfile: new AuctionsBidderProfileService(auctionsSignInAccounts),
    laxAuctionsSignIn: new LaxAuctionsSignInService(
      laxAuctionsRecordingFrom,
      new DrizzleLaxAuctionsSubjectReader(db),
      new DrizzleLaxAuctionsUseRepository(db),
    ),
    subjectExportService: createBidSubjectExportService({
      db,
      files: new SubjectExportFileSigner(infra.objectStorage),
      webOrigin: env.WEB_ORIGIN,
    }),
    adminMarketingEventsService: userMisc.adminMarketingEventsService,
    emailUnsubscribeService: userMisc.emailUnsubscribeService,
    bidding: createBiddingRouteServices({
      bidPlacer: biddingSaleroom.bidService,
      absenteeBidService: biddingSaleroom.absenteeBidService,
      autoBidService: biddingSaleroom.autoBidService,
      conditionReportService: catalog.conditionReportService,
      saleRegistrationBuyer: biddingSaleroom.saleRegistrationService,
      telephoneBidBookingBuyer: catalog.telephoneBidBookingService,
      lotService: catalog.lotService,
      lotViewerState,
      displayPairingService: biddingSaleroom.displayPairingService,
      displaySnapshotReader: biddingSaleroom.displaySnapshotReader,
      bidRefusals,
      bidderIdentities: repos.adminUserReader,
    }),
    identityRoutes: createIdentityRouteServices({
      accountSecurity: {
        env,
        identityIssuer,
        emailService: infra.emailService,
        authAuditPublisher: platform.authAuditPublisher,
        authCredentialReader: identityIssuer,
      },
      legalEntityRepository: repos.legalEntityRepository,
      personalLegalEntityResolver: userMisc.personalLegalEntityResolver,
      orgModuleGate: userMisc.orgModuleGate,
      userService: userMisc.userService,
      pendingInvitationsReader: repos.pendingInvitationsReader,
      invitationLifecycleService: platform.invitationLifecycleService,
      legalEntityAccessService: platform.legalEntityAccessService,
      memberManagementService: platform.memberManagementService,
      organisationInvitationService: platform.organisationInvitationService,
      organizationOnboardingService: platform.organizationOnboardingService,
      organizationOnboardingFlowService: platform.organizationOnboardingFlowService,
      orgTwoFactorPolicy: twoFactorPolicy,
      rememberedAccountStore: repos.rememberedAccountStore,
      recordAccountReader: repos.recordAccountReader,
    }),
    userRoutes: createUserRouteServices({
      env,
      auctionsSignInDetails: auctionsSignInAccounts,
      bidPortfolioReader: repos.bidPortfolioReader,
      recordPeople: new DrizzleRecordPeopleReader(db),
      lotFulfilmentRepository: payments.lotFulfilmentRepository,
      paymentGroupFacts: new DrizzlePaymentGroupFactsReader(db),
      personalLegalEntityResolver: userMisc.personalLegalEntityResolver,
      lotViewerState,
      paymentEligibility: payments.paymentEligibility,
      sourceOfFundsRepository: repos.sourceOfFundsRepository,
      settlementCompliance: payments.settlementCompliancePolicy,
      categoryInterestsEligibilityReader: repos.categoryInterestsEligibilityReader,
      categoryInterestsRepository: repos.categoryInterestsRepository,
      accountOnboardingService: userMisc.accountOnboardingService,
      accountOnboardingGate: userMisc.accountOnboardingGate,
      marketingEventService: complianceMedia.marketingEventService,
      attributionStore: complianceMedia.attributionStore,
      marketingAttributionEnabled: complianceMedia.marketingAttributionEnabled,
      userService: userMisc.userService,
      mediaUrlResolver: complianceMedia.mediaUrlResolver,
      identityTimeZone: identityIssuer,
      conditionReportService: catalog.conditionReportService,
      userDashboardReadService: userMisc.userDashboardReadService,
      lotService: catalog.lotService,
      paymentBuyerService: payments.paymentBuyerService,
      mediaAssetEnricher: complianceMedia.mediaAssetEnricher,
      saleService: catalog.saleService,
      watchlistService: userMisc.watchlistService,
      artistWatchlistService: userMisc.artistWatchlistService,
      savedSearchService: userMisc.savedSearchService,
      notificationQueryService: userNotification.notificationQueryService,
      notificationAccountMuteService: new NotificationAccountMuteService(
        repos.notificationAccountMuteRepository,
      ),
      vapidPublicKey: env.VAPID_PUBLIC_KEY ?? null,
      pushSubscriptionRepository: repos.pushSubscriptionRepository,
      notificationPreferenceRepository: repos.notificationPreferenceRepository,
      uiPreferenceService: platform.uiPreferenceService,
      profileService: userMisc.profileService,
      addressService: userMisc.addressService,
      sessionRevocation,
      authAuditPublisher: platform.authAuditPublisher,
      twoFactorRequirement: twoFactorPolicy,
      requireBuyingAccount: userMisc.requireSubmissionsLegalEntityContext,
      staffInvitationAccept: userMisc.staffInvitationAccept,
      watchlistReminders,
    }),
    admin: {
      ...admin.admin,
      homeSummary,
      homeToday,
      inventoryMoves,
      bidCeilings,
      collectionSettings,
      collectionStorage,
      collectionStorageFollowUp,
      collectionDesk,
      staffTwoFactorPolicy: twoFactorPolicy,
      twoFactorReset,
      staffEmailChange,
      staffAccess,
      staffRoles,
      laxAdminRoles: laxAdminRoleChanges,
      savedViews,
      atg,
      buyerAgentAuthorisations,
      deliveryQuotes: organisationBuying.staffDeliveryQuotes,
      deliveries: adminDeliveries,
      marketingEnquiries: marketingEnquiries.desk,
      enquiryReplies: marketingEnquiries.replies,
      enquiryReplyDrafts: marketingEnquiries.replyDrafts,
      enquiryQuarantine: marketingEnquiries.quarantine,
      privateSaleDeals: payments.privateSaleDeals.desk,
      enquiryConversion: payments.privateSaleDeals.conversion,
      dealArtworks: createDealArtworkSearch({
        db,
        media: complianceMedia.mediaUrlResolver,
        lockLinks: createDealLockLinks({ db, env }),
      }),
      enquiryRouting: marketingEnquiries.routing,
      purchaseProblems: adminPurchaseProblems,
      dataRequests: adminDataRequests,
      stepUp: staffStepUp,
      idempotencyStore: new RedisIdempotencyStore(infra.redis),
    },
    finance,
    platformCron,
    compliance,
    catalogRoutes,
    submissionRoutes,
    buyerAgents,
    organisationMembership,
    organisationHome,
    organisationBuying: organisationBuying.client,
    organisationSelling,
    reoffer,
    directBankRefund,
    sellerProceeds,
    organisationAccess,
    organisationWorkspace,
    organisationTeam,
    organisationSecurity,
    queueAdmin: userMisc.queueAdmin,
    closeBullQueues: userMisc.closeBullQueues,
    salePaddleEnsurer: catalog.salePaddleEnsurer,
  };
}

export type {
  ContainerAdminMarketingEventsRoutesSlice,
  ContainerAdminMyStaffToolsRoutesSlice,
  ContainerAdminOnsiteEventRoutesSlice,
  ContainerAdminPayoutRoutesSlice,
  ContainerAdminPlatformRoutesSlice,
  ContainerAdminQueuesRoutesSlice,
  ContainerAdminRoutesSlice,
  ContainerAdminSlice,
  ContainerArtistRoutesSlice,
  ContainerAuthRoutesSlice,
  ContainerBidRoutesSlice,
  ContainerBiddingRoutesSlice,
  ContainerIdentityRoutesSlice,
  ContainerBiddingSaleroomSlice,
  ContainerCatalogAdminReadersSlice,
  ContainerCatalogSlice,
  ContainerCategoryRoutesSlice,
  ContainerComplianceMediaSlice,
  ContainerCredentialSetupSlice,
  ContainerCronSlice,
  ContainerEmailRoutesSlice,
  ContainerExportRoutesSlice,
  ContainerExposedRepositoriesSlice,
  ContainerForgotPasswordSlice,
  ContainerInfraSlice,
  ContainerInboundWebhookRoutesSlice,
  ContainerInternalCronRoutesSlice,
  ContainerInternalIdentityEmailRoutesSlice,
  ContainerInternalIdentityDeletionEligibilityRoutesSlice,
  ContainerInternalIdentityAuctionsBidderProfileRoutesSlice,
  ContainerInternalIdentityLaxAuctionsSignInRoutesSlice,
  ContainerInternalInventoryRoutesSlice,
  ContainerInternalIdentitySubjectExportRoutesSlice,
  ContainerInternalIdentitySubjectUsageRoutesSlice,
  ContainerKycRoutesSlice,
  ContainerLegalEntityBuyerAgentRoutesSlice,
  ContainerLegalEntityMemberRoutesSlice,
  ContainerOrganisationMembershipRoutesSlice,
  ContainerOrganisationHomeRoutesSlice,
  ContainerOrganisationBuyingRoutesSlice,
  ContainerOrganisationSellingRoutesSlice,
  ContainerReofferRoutesSlice,
  ContainerOrganisationAccessRoutesSlice,
  ContainerOrganisationWorkspaceRoutesSlice,
  ContainerOrganisationTeamRoutesSlice,
  ContainerOrganisationSecurityRoutesSlice,
  ContainerLegalEntityRoutesSlice,
  ContainerLotCatalogSlice,
  ContainerLotDocumentRoutesSlice,
  ContainerLotLifecycleSlice,
  ContainerLotReadRoutesSlice,
  ContainerLotRouteDepsSlice,
  ContainerLotRoutesSlice,
  ContainerLotSaleSlice,
  ContainerMarketingRoutesSlice,
  ContainerMarketingEnquiryRoutesSlice,
  ContainerNewsletterRoutesSlice,
  ContainerAlertRoutesSlice,
  ContainerOnsiteEventRoutesSlice,
  ContainerOnsiteEventSlice,
  ContainerOrganizationOnboardingRoutesSlice,
  ContainerOrganizationRoutesSlice,
  ContainerPasswordStepUpSlice,
  ContainerPaymentHttpRoutesSlice,
  ContainerPaymentsSlice,
  ContainerPayoutRoutesSlice,
  ContainerPrivateSaleDealRoutesSlice,
  ContainerPayoutStatementRoutesSlice,
  ContainerPlatformSlice,
  ContainerPostmarkInboundRoutesSlice,
  ContainerPostmarkWebhookRoutesSlice,
  ContainerPressRoutesSlice,
  ContainerQrRoutesSlice,
  ContainerRepositoriesSlice,
  ContainerRootSlice,
  ContainerSaleDocumentRoutesSlice,
  ContainerSaleRegistrationSlice,
  ContainerSaleroomDisplayRoutesSlice,
  ContainerStripeConnectRoutesSlice,
  ContainerStripeWebhookRoutesSlice,
  ContainerSubmissionDocumentRoutesSlice,
  ContainerSubmissionRoutesSlice,
  ContainerTelephoneBookingRoutesSlice,
  ContainerBuyerTelephoneBookingRoutesSlice,
  ContainerAdminTelephoneBookingRoutesSlice,
  ContainerUploadRoutesSlice,
  ContainerUserMiscSlice,
  ContainerUserProfileSlice,
  ContainerUserAccountRoutesSlice,
  ContainerUserRouteServicesSlice,
  ContainerUserSuspensionExposureSlice,
  ContainerUserUtilitySlice,
  ContainerVenueRoutesSlice,
  ContainerVeriffWebhookRoutesSlice,
  ContainerXeroWebhookRoutesSlice,
  ContainerZohoWebhookRoutesSlice,
  ContainerSaleAuxRoutesSlice,
  ContainerSaleFollowRoutesSlice,
  ContainerSaleLifecycleWriteRoutesSlice,
  ContainerSaleLotMembershipRoutesSlice,
  ContainerSaleReadRoutesSlice,
  ContainerSaleRoutesSlice,
  LotLifecyclePort,
  LotReadPort,
  SaleLifecycleWritePort,
  SaleLookupPort,
  SaleLotMembershipPort,
  SaleReadPort,
  SaleroomReadPort,
  TelephoneBookingRoutePort,
  TelephoneBidBookingServicePort,
} from "./container/container-slices.js";
