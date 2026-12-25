import type { Database } from "@auction/db";
import type { ILotCancelledLifecycleRecorder } from "@auction/persistence/interfaces";
import {
  DrizzleBidCeilingSettingsStore,
  DrizzleConsignmentAgreementRepository,
  DrizzleConsignmentMessageRepository,
  DrizzlePrivateSaleDealQueryRepository,
} from "@auction/persistence/repositories";
import {
  DrizzleLotSoftDeleteGuardReader,
  DrizzleLotSoftDeleteSideEffects,
  DrizzleLotTransitionGuardReader,
  DrizzleSaleSoftDeleteGuardReader,
  DrizzleSaleSoftDeleteSideEffects,
  DrizzleUnsoldLotFollowUpRepository,
  SalePressArchiveRepository,
  createDrizzleLotTransitionRepository,
} from "@auction/persistence/repositories";
import type { LotCancelledPayload } from "../domain/lot-events.js";
import type { Env } from "../env.js";
import { LotJobScheduler } from "../jobs/lot-job-scheduler.js";
import { createBaseLogger } from "../lib/logger.js";
import {
  type PlatformCatalogLegalEntityIdProvider,
  createPlatformCatalogLegalEntityIdProvider,
} from "../lib/platform-catalog-legal-entity.js";
import { ArtistDeleteService } from "../services/artist-delete.service.js";
import { ArtistProfileService } from "../services/artist-profile.service.js";
import { CatalogSoftDeleteOrchestrator } from "../services/catalog/catalog-soft-delete-orchestrator.js";
import { CategoryService } from "../services/category.service.js";
import { ConditionReportService } from "../services/condition-report.service.js";
import {
  ConsignmentAgreementService,
  type IConsignmentAgreementService,
} from "../services/consignment-agreement/consignment-agreement.service.js";
import { ConsignmentAssignmentService } from "../services/consignment-messages/consignment-assignment.service.js";
import { ConsignmentThreadAudit } from "../services/consignment-messages/consignment-thread-audit.js";
import type {
  IItemSubmissionAdminApi,
  IItemSubmissionSellerApi,
  IItemSubmissionService,
} from "../services/interfaces/item-submission-apis.js";
import type { ILotJobScheduler } from "../services/interfaces/job-scheduler.js";
import type { ILotService } from "../services/interfaces/lot-service.js";
import type { ILotSoftDeleteService } from "../services/interfaces/lot-soft-delete.js";
import type { ILotStatusAdminService } from "../services/interfaces/lot-status-admin.js";
import type { ISalePublishService } from "../services/interfaces/sale-publish.js";
import type { ISaleService } from "../services/interfaces/sale-service.js";
import type { ISaleSoftDeleteService } from "../services/interfaces/sale-soft-delete.js";
import type { IConsignmentAfterSaleHttpApplicationService } from "../services/interfaces/submission-routes/consignment-after-sale-http.js";
import { ItemSubmissionService } from "../services/item-submission.service.js";
import { LotNotificationCoordinator } from "../services/lot-notification-coordinator.js";
import { LotSoftDeleteService } from "../services/lot-soft-delete.service.js";
import {
  type ILotStaffReadService,
  LotStaffReadService,
} from "../services/lot-staff-read.service.js";
import { LotStatusAdminService } from "../services/lot-status-admin.service.js";
import { LotTransitionOrchestrator } from "../services/lot-transition-orchestrator.js";
import { LotService } from "../services/lot.service.js";
import { PressArchiveReadService } from "../services/press-archive-read.service.js";
import { SaleBiddersService } from "../services/sale-bidders.service.js";
import { SaleFollowService } from "../services/sale-follow.service.js";
import { SaleListReadService } from "../services/sale-list-read.service.js";
import {
  type ISaleResultsSummaryService,
  SaleResultsSummaryService,
} from "../services/sale-results-summary.service.js";
import { SaleSoftDeleteService } from "../services/sale-soft-delete.service.js";
import { SaleStaffStateFactsService } from "../services/sale-staff-state-facts.service.js";
import { SaleStatusTransitionService } from "../services/sale-status-transition.service.js";
import { SaleService } from "../services/sale.service.js";
import { SalePublishService } from "../services/sale/sale-publish.service.js";
import { SellerIdentityReader } from "../services/submission/seller-identity.reader.js";
import { SubmissionAccessGuard } from "../services/submission/submission-access-guard.js";
import { VenueService } from "../services/venue.service.js";
import { createSelfServiceIdentityEligibilityGate } from "./create-bid-eligibility.js";
import type { ContainerCatalogAdminReaders } from "./create-catalog-admin-readers.js";
import type { ContainerComplianceMedia } from "./create-compliance-media.js";
import { createConsignmentAfterSaleServices } from "./create-consignment-after-sale-services.js";
import type { ContainerInfra } from "./create-infra.js";
import type { ContainerLotLifecycle } from "./create-lot-lifecycle.js";
import type { ContainerPlatformServices } from "./create-platform-services.js";
import type { ContainerRepositories } from "./create-repositories.js";
import type { ContainerSaleRegistrationServices } from "./create-sale-registration-services.js";

function asLotCancelledRecorder(
  recorder: ContainerPlatformServices["lotLifecycleRecording"],
): ILotCancelledLifecycleRecorder | null {
  if (!recorder) return null;
  return {
    recordCancelled: (tx, lot, reason, actorUserId) =>
      recorder.recordCancelled(tx, lot, reason as LotCancelledPayload["reason"], actorUserId),
  };
}

export type ContainerLotCatalogServices = {
  lotJobScheduler: ILotJobScheduler;
  lotTransitionOrchestrator: LotTransitionOrchestrator;
  lotService: ILotService;
  conditionReportService: ConditionReportService;
  saleFollowService: SaleFollowService;
  resolvePlatformCatalogLegalEntityId: PlatformCatalogLegalEntityIdProvider;
  saleService: ISaleService;
  saleListReadService: SaleListReadService;
  lotStaffReadService: ILotStaffReadService;
  saleResultsSummaryService: ISaleResultsSummaryService;
  pressArchiveReadService: PressArchiveReadService;
  saleSoftDeleteService: ISaleSoftDeleteService;
  lotSoftDeleteService: ILotSoftDeleteService;
  saleStatusTransitionService: SaleStatusTransitionService;
  saleBiddersService: SaleBiddersService;
  itemSubmissionService: IItemSubmissionService;
  itemSubmissionSellerApi: IItemSubmissionSellerApi;
  itemSubmissionAdminApi: IItemSubmissionAdminApi;
  consignmentAgreementService: IConsignmentAgreementService;
  consignmentAfterSaleHttp: IConsignmentAfterSaleHttpApplicationService;
  categoryService: CategoryService;
  venueService: VenueService;
  artistProfileService: ArtistProfileService;
  artistDeleteService: ArtistDeleteService;
};

export type CreateLotCatalogServicesInput = {
  env: Env;
  db: Database;
  infra: ContainerInfra;
  repos: ContainerRepositories;
  platform: ContainerPlatformServices;
  lotLifecycle: ContainerLotLifecycle;
  complianceMedia: ContainerComplianceMedia;
  saleRegistration: ContainerSaleRegistrationServices;
  adminReaders: ContainerCatalogAdminReaders;
};

export function createLotCatalogServices(
  input: CreateLotCatalogServicesInput,
): ContainerLotCatalogServices {
  const {
    env,
    db,
    infra,
    repos,
    platform,
    lotLifecycle,
    complianceMedia,
    saleRegistration,
    adminReaders,
  } = input;
  const { bullConnection } = infra;
  const {
    lotRepo,
    saleRepo,
    repoFactory,
    watchlistRepo,
    legalEntityNotificationRecipients,
    legalEntityRepository,
    saleFollowRepo,
    venueRepo,
    saleBiddersReader,
    itemSubmissionRepository,
    userRepo,
    categoryRepo,
    artistProfileRepo,
  } = repos;
  const {
    userNotificationPublisher,
    domainEventSink,
    transactionRunner,
    notificationDispatcher,
    notificationFactory,
    lotLifecycleRecording,
    stripeConnectService,
    artistRegistryService,
    notificationService,
  } = platform;
  const { lotLifecycleService } = lotLifecycle;
  const { mediaUrlResolver, catalogueMediaUrlResolver, mediaAssetEnricher, imageCleanupService } =
    complianceMedia;
  const { qrCodeService } = adminReaders;
  const saleChannelReader = repos.atgLinkReader;
  const { telephoneBidBookingService } = saleRegistration;

  const lotJobScheduler: ILotJobScheduler = new LotJobScheduler(
    bullConnection,
    (lotId) => lotLifecycleService.processActivateJob(lotId),
    (lotId) => lotLifecycleService.processEndJob(lotId),
  );

  const lotTransitionGuardReader = new DrizzleLotTransitionGuardReader(db);
  const lotTransitionRepository = createDrizzleLotTransitionRepository(db);
  const lotTransitionOrchestrator = new LotTransitionOrchestrator(
    transactionRunner,
    lotTransitionRepository,
    lotTransitionGuardReader,
    lotLifecycleRecording,
    lotRepo,
    lotJobScheduler,
    new DrizzleUnsoldLotFollowUpRepository(db),
  );

  const lotNotificationCoordinator = new LotNotificationCoordinator(
    repos.notificationWriteRepo,
    userNotificationPublisher,
  );

  const lotService = new LotService({
    lotRepo,
    saleRepo,
    bids: repoFactory.root.bid,
    watchlist: watchlistRepo,
    jobScheduler: lotJobScheduler,
    lotNotifications: lotNotificationCoordinator,
    lotCloseNotifier: notificationService,
    imageCleanup: imageCleanupService,
    legalEntityNotificationRecipients,
    legalEntityRepository,
    enforceIndividualConnectOnPublish: stripeConnectService.isConfigured(),
    transactionRunner,
    domainEventSink,
    mediaUrlResolver,
    catalogueMediaUrlResolver,
    mediaAssetEnricher,
    englishOnlyAuctions: env.ENGLISH_ONLY_AUCTIONS,
    lotLifecycleRecording,
    lotTransitionOrchestrator,
    qrCodeService,
    telephoneBidBookingService,
    repoFactory,
    saleChannelReader,
    bidCeilings: new DrizzleBidCeilingSettingsStore(db),
    publicLotResults: repos.publicLotResultReader,
    bidderPaddles: repos.bidderPaddleReader,
    bidderIdentities: repos.adminUserReader,
    // Seller withdrawal requests and the staff decisions on them are review tasks.
    adminReviewTaskRepository: repos.adminReviewTaskRepository,
  });

  const conditionReportService = new ConditionReportService(
    transactionRunner,
    lotRepo,
    legalEntityRepository,
    domainEventSink,
    notificationDispatcher,
    notificationFactory,
    repos.conditionReportRequestRepository,
    // Condition reports are an unconditional hard gate, independent of the
    // self-service bidding rollout flag.
    createSelfServiceIdentityEligibilityGate(db),
  );

  const saleFollowService = new SaleFollowService(saleFollowRepo, saleRepo);
  const resolvePlatformCatalogLegalEntityId = createPlatformCatalogLegalEntityIdProvider({
    reader: repos.platformCatalogLegalEntityReader,
    configuredId: env.PLATFORM_CATALOG_LEGAL_ENTITY_ID,
  });
  const salePublishService: ISalePublishService = new SalePublishService({
    saleRepo,
    lotRepo,
    jobScheduler: lotJobScheduler,
    resolvePlatformCatalogLegalEntityId,
    imageCleanup: imageCleanupService,
    saleFollowReader: saleFollowService,
    mediaUrlResolver,
    catalogueMediaUrlResolver,
    mediaAssetEnricher,
    englishOnlyAuctions: env.ENGLISH_ONLY_AUCTIONS,
    transactionRunner,
    domainEventSink,
    lotLifecycleRecording,
    legalEntityRepository,
    venueRepository: venueRepo,
    enforceIndividualConnectOnPublish: stripeConnectService.isConfigured(),
    qrCodeService,
    repoFactory,
    saleChannelReader,
    telephoneBookings: telephoneBidBookingService,
  });
  const saleService = new SaleService({
    saleRepo,
    lotRepo,
    jobScheduler: lotJobScheduler,
    resolvePlatformCatalogLegalEntityId,
    imageCleanup: imageCleanupService,
    saleFollowReader: saleFollowService,
    mediaUrlResolver,
    catalogueMediaUrlResolver,
    mediaAssetEnricher,
    englishOnlyAuctions: env.ENGLISH_ONLY_AUCTIONS,
    transactionRunner,
    domainEventSink,
    lotLifecycleRecording,
    legalEntityRepository,
    venueRepository: venueRepo,
    enforceIndividualConnectOnPublish: stripeConnectService.isConfigured(),
    qrCodeService,
    repoFactory,
    saleChannelReader,
    publicLotResults: repos.publicLotResultReader,
    invoicedSalePrices: repos.invoicedSalePriceReader,
    salePublishService,
  });
  const saleResultsSummaryService = new SaleResultsSummaryService(
    repos.saleResultLotsReader,
    saleChannelReader,
    repos.invoicedSalePriceReader,
  );
  const saleStaffStateFacts = new SaleStaffStateFactsService(
    repos.saleroomPausedReader,
    infra.atgSyncQueue != null,
  );
  const lotStaffReadService = new LotStaffReadService(saleChannelReader, saleStaffStateFacts);
  const saleListReadService = new SaleListReadService(
    saleRepo,
    lotRepo,
    catalogueMediaUrlResolver,
    mediaAssetEnricher,
    saleChannelReader,
    saleResultsSummaryService,
    repos.publicLotResultReader,
    repos.invoicedSalePriceReader,
    saleStaffStateFacts,
    repos.saleroomRunningReader,
  );
  const pressArchiveReadService = new PressArchiveReadService(
    new SalePressArchiveRepository(saleRepo),
  );
  const catalogSoftDeleteOrchestrator = new CatalogSoftDeleteOrchestrator(
    lotJobScheduler,
    domainEventSink,
  );
  const lotSoftDeleteGuardReader = new DrizzleLotSoftDeleteGuardReader(db);
  const saleSoftDeleteGuardReader = new DrizzleSaleSoftDeleteGuardReader(db);
  const lotCancelledRecorder = asLotCancelledRecorder(lotLifecycleRecording);
  const saleSoftDeleteSideEffects = new DrizzleSaleSoftDeleteSideEffects(db, lotCancelledRecorder);
  const saleSoftDeleteService = new SaleSoftDeleteService(
    saleRepo,
    lotRepo,
    saleSoftDeleteGuardReader,
    saleSoftDeleteSideEffects,
    catalogSoftDeleteOrchestrator,
    saleChannelReader,
  );
  const lotSoftDeleteSideEffects = new DrizzleLotSoftDeleteSideEffects(db, lotCancelledRecorder);
  const lotSoftDeleteService = new LotSoftDeleteService(
    lotRepo,
    saleRepo,
    lotSoftDeleteGuardReader,
    lotSoftDeleteSideEffects,
    catalogSoftDeleteOrchestrator,
    saleChannelReader,
  );
  const lotStatusAdminService: ILotStatusAdminService = new LotStatusAdminService(
    saleRepo,
    lotRepo,
    lotJobScheduler,
    transactionRunner,
    lotLifecycleRecording,
    legalEntityRepository,
    stripeConnectService.isConfigured(),
    repoFactory,
    notificationService,
  );
  const saleStatusTransitionService = new SaleStatusTransitionService(
    saleRepo,
    lotRepo,
    lotJobScheduler,
    transactionRunner,
    domainEventSink,
    lotLifecycleRecording,
    legalEntityRepository,
    stripeConnectService.isConfigured(),
    repoFactory,
    lotStatusAdminService,
    lotLifecycleService,
  );

  const saleBiddersService = new SaleBiddersService(saleBiddersReader, saleRepo);
  const consignmentAgreementRepository = new DrizzleConsignmentAgreementRepository(db);
  const sellerIdentity = new SellerIdentityReader(legalEntityRepository, repos.kycRepository);
  const itemSubmissionService = new ItemSubmissionService(
    transactionRunner,
    itemSubmissionRepository,
    userRepo,
    notificationDispatcher,
    imageCleanupService,
    legalEntityNotificationRecipients,
    legalEntityRepository,
    domainEventSink,
    mediaUrlResolver,
    mediaAssetEnricher,
    lotLifecycleRecording,
    repoFactory,
    consignmentAgreementRepository,
    sellerIdentity,
    repos.staffRoster,
    new ConsignmentAssignmentService({
      messages: new DrizzleConsignmentMessageRepository(db),
      audit: new ConsignmentThreadAudit(domainEventSink),
    }),
    new DrizzlePrivateSaleDealQueryRepository(db),
  );
  const consignmentAgreementService = new ConsignmentAgreementService({
    agreements: consignmentAgreementRepository,
    submissions: itemSubmissionRepository,
    people: userRepo,
    dispatcher: notificationDispatcher,
    recipients: legalEntityNotificationRecipients,
    events: domainEventSink,
    sellerIdentity,
    legalEntities: legalEntityRepository,
  });

  const consignmentAfterSaleHttp = createConsignmentAfterSaleServices({
    access: new SubmissionAccessGuard(itemSubmissionRepository),
    db,
    submissions: itemSubmissionRepository,
    lots: lotRepo,
    agreements: consignmentAgreementRepository,
    legalEntities: legalEntityRepository,
    people: userRepo,
    recipients: legalEntityNotificationRecipients,
    reviewTasks: repos.adminReviewTaskRepository,
    dispatcher: notificationDispatcher,
    events: domainEventSink,
    sellerIdentity,
    sellerApi: itemSubmissionService,
    lotService,
    log: createBaseLogger(env),
  });

  const categoryService = new CategoryService(categoryRepo, domainEventSink);
  const venueService = new VenueService(venueRepo, domainEventSink);
  const artistProfileService = new ArtistProfileService(artistProfileRepo, artistRegistryService);
  const artistDeleteService = new ArtistDeleteService(
    artistProfileRepo,
    artistProfileRepo,
    transactionRunner,
    domainEventSink,
  );

  return {
    lotJobScheduler,
    lotTransitionOrchestrator,
    lotService,
    conditionReportService,
    saleFollowService,
    resolvePlatformCatalogLegalEntityId,
    saleService,
    saleListReadService,
    lotStaffReadService,
    saleResultsSummaryService,
    pressArchiveReadService,
    saleSoftDeleteService,
    lotSoftDeleteService,
    saleStatusTransitionService,
    saleBiddersService,
    itemSubmissionService,
    itemSubmissionSellerApi: itemSubmissionService,
    itemSubmissionAdminApi: itemSubmissionService,
    consignmentAgreementService,
    consignmentAfterSaleHttp,
    categoryService,
    venueService,
    artistProfileService,
    artistDeleteService,
  };
}
