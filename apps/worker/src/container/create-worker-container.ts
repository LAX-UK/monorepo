import { ArtworkOfferLock } from "@auction/artwork-register-contracts";
import {
  assertRuntimeOwnership,
  noopWebPublicCacheInvalidator,
  webPublicCacheInvalidatorFromEnv,
} from "@auction/background-runtime";
import { closeDb, createDb } from "@auction/db";
import { SharpCoverImageAnalyser } from "@auction/image-processing";
import { captureBackgroundError, initNodeSentry } from "@auction/observability";
import { createRedisClient } from "@auction/observability/redis-client";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleLaxAuctionsUseRepository,
  DrizzleLotRegisterLinkReader,
  DrizzleRegisterLotIntegrityReader,
  DrizzleUnsoldChoiceDeadlineStore,
  DrizzleUnsoldLotFollowUpRepository,
  DrizzleZohoCutoverWorkerModes,
  DrizzleZohoSyncHealthStore,
} from "@auction/persistence/repositories";
import { DrizzleRepositoryFactory } from "@auction/persistence/repositories";
import { DrizzleWebhookEventRepository } from "@auction/persistence/repositories";
import {
  DEAD_LETTER_QUEUE_NAME,
  LOT_LIFECYCLE_QUEUE_NAME,
  PAYOUT_SEND_QUEUE_NAME,
  QUEUE_REGISTRY,
  type QueueName,
  ZOHO_CATALOGUE_SYNC_QUEUE_NAME,
  createBullQueueOptions,
  listWorkerHeartbeatKeys,
  registerDlqHandlers,
} from "@auction/queues";
import { getBullMqTelemetry } from "@auction/queues/bullmq-telemetry";
import { Queue } from "bullmq";
import type { Redis } from "ioredis";
import pino, { type Logger } from "pino";
import {
  createWorkerAbsenteeReplayPort,
  isWorkerAbsenteeReplayReady,
} from "../bidding/create-worker-absentee-replay.js";
import { isWorkerBidKycEnforcementActive } from "../bidding/create-worker-bid-eligibility.js";
import { createWorkerBiddingComposition } from "../bidding/create-worker-bidding.js";
import { type WorkerEnv, loadWorkerEnv } from "../env.js";
import { createWorkerFinanceCronHandlers } from "../finance/create-worker-finance-cron.js";
import { createWorkerFinanceServices } from "../finance/create-worker-finance-services.js";
import type { FinanceCronDispatchContext } from "../finance/finance-cron-dispatch.js";
import { createPayoutSendJob } from "../finance/payout-send-job.js";
import { createCrmSyncService } from "../integrations/crm/create-crm-sync-stack.js";
import {
  createXeroLiveExecutorPortsFromStack,
  syncXeroInvoiceWebhookLocal,
} from "../integrations/xero/create-xero-live-executor-ports-local.js";
import { createQueueRecheckHook } from "../integrations/zoho/catalogue/catalogue-recheck-queue.js";
import { createZohoCrmGateway } from "../integrations/zoho/create-zoho-crm-gateway.js";
import { setZohoTokenRefreshObserver } from "../integrations/zoho/oauth-token-refresh.js";
import { assertZohoCrmOrgEnvironment } from "../integrations/zoho/zoho-crm-org-check.js";
import { ZohoScopeHealth } from "../integrations/zoho/zoho-scope-health.js";
import { ZohoTokenHealthMonitor } from "../integrations/zoho/zoho-token-health.js";
import { createRelayLagWatch } from "../jobs/identity-outbox-relay-lag.js";
import { runIdentityOutboxRelayJob } from "../jobs/identity-outbox-relay.job.js";
import { marketingEventsOutcomeTotal } from "../jobs/marketing-event-processor.js";
import type { ProcessInboundWebhookDeps } from "../jobs/process-inbound-webhook-event.js";
import { checkRegisterLotIntegrity } from "../jobs/register-lot-integrity-check.js";
import { checkLaxAuctionsRecordingFrom } from "../lax-auctions-recording-from.js";
import {
  ClamAvHttpMalwareScanner,
  ClamAvMalwareScanner,
  NoOpMalwareScanner,
} from "../lib/malware-scanner.js";
import { isMarketingEventsEnabled } from "../lib/marketing-events-enabled.js";
import { queueRuntimeEnvFromWorkerEnv } from "../lib/queue-runtime-env.js";
import { runtimeOwnershipConfigFromWorkerEnv } from "../lib/runtime-ownership-config.js";
import { loadSentryMonitorSlugs } from "../lib/sentry-cron.js";
import { SharpImageProcessor } from "../lib/sharp-image-processor.js";
import { createUploadStorage } from "../lib/upload-storage.js";
import { registerWorkerLotLifecycleConsumer } from "../lifecycle/register-lot-lifecycle-worker.js";
import {
  assertLifecycleExecutionOwner,
  createWorkerLifecycleExecutor,
} from "../lifecycle/worker-lifecycle-executor.js";
import { marketingEventsCapiBatchSize } from "../marketing/meta-capi-batch-collector.js";
import { BidOfferLockRecorder } from "../projectors/artwork-offer-lock.js";
import { createProjectorRunner } from "../projectors/runner.js";
import { UnsoldChoiceDeadlineRecorder } from "../projectors/unsold-choice-deadline.js";
import { UnsoldFollowUpOpener } from "../projectors/unsold-follow-up.js";
import { DrizzleLaxAuctionsMergeAccountReader } from "../repositories/drizzle-lax-auctions-merge-account.reader.js";
import { DrizzleWebPublicCacheReader } from "../repositories/drizzle-web-public-cache.reader.js";
import { RetentionHoldAlerts } from "../retention/kyc-retention-hold-alert.js";
import { DomainEventSalePastPlannedEndAlerts } from "../saleroom/sale-past-planned-end-alerts.js";
import { DomainEventSaleroomSessionOpenAlerts } from "../saleroom/saleroom-session-open-alerts.js";
import { ShopIdentityProjectionService } from "../services/shop-identity-projection.service.js";
import { registerAccountingWorkers } from "../workers/register-accounting-workers.js";
import { registerAlertWorkers } from "../workers/register-alert-workers.js";
import { registerAtgSyncWorker } from "../workers/register-atg-sync-worker.js";
import { registerCollectionWorkers } from "../workers/register-collection-workers.js";
import { registerComplianceWorkers } from "../workers/register-compliance-workers.js";
import { registerCronWorkers } from "../workers/register-cron-workers.js";
import { registerEmailWorker } from "../workers/register-email-worker.js";
import { registerFailedJobsWatchWorker } from "../workers/register-failed-jobs-watch-worker.js";
import { registerMarketingWorkers } from "../workers/register-marketing-workers.js";
import { registerMediaWorkers } from "../workers/register-media-workers.js";
import { registerPayoutWorkers } from "../workers/register-payout-workers.js";
import { registerPurgeWorkers } from "../workers/register-purge-workers.js";
import { registerReofferWorkers } from "../workers/register-reoffer-workers.js";
import { registerSaleroomWorkers } from "../workers/register-saleroom-workers.js";
import { registerSubjectExportWorker } from "../workers/register-subject-export-worker.js";
import { registerWebhookWorker } from "../workers/register-webhook-worker.js";
import { registerZohoCatalogueWorker } from "../workers/register-zoho-catalogue-worker.js";
import { registerZohoListingWorker } from "../workers/register-zoho-listing-worker.js";
import type { WorkerBootstrapDeps, WorkerDb } from "../workers/types.js";
import {
  createReportWorkerJobFailure,
  registerWorkerErrorHandlers,
} from "../workers/worker-utils.js";
import { createAccountingRuntime } from "./create-accounting-runtime.js";
import { createAtgSyncRuntime } from "./create-atg-sync-runtime.js";
import { createBidAlertRuntime } from "./create-bid-alert-runtime.js";
import { createExportProviderDeps } from "./create-export-provider-deps.js";
import { createFailedJobsWatch } from "./create-failed-jobs-watch.js";
import { createReofferClock } from "./create-reoffer-clock.js";
import { createWorkerRepositories } from "./create-worker-repositories.js";
import { createZohoArtworkListing } from "./create-zoho-artwork-listing.js";
import { createZohoArtworkLocation } from "./create-zoho-artwork-location.js";
import { createZohoArtworkSyncRuntime } from "./create-zoho-artwork-sync.js";
import { createZohoArtworkWriteback } from "./create-zoho-artwork-writeback.js";
import { createZohoCampaignsSuppressionRuntime } from "./create-zoho-campaigns-suppression.js";
import { createZohoCatalogueSyncRuntime } from "./create-zoho-catalogue-sync.js";
import { createZohoFulfilmentMirror } from "./create-zoho-fulfilment-mirror.js";
import { createZohoQcReady } from "./create-zoho-qc-ready.js";
import { createZohoStatusNightly } from "./create-zoho-status-nightly.js";
import { CutoverModeReporter, workerZohoPrintModes } from "./cutover-mode-reporter.js";

export type WorkerContainer = {
  env: WorkerEnv;
  db: WorkerDb;
  redis: Redis;
  /** Books' own Redis connection (budget, rate window, refresh lock); set only when Books is configured. */
  booksRedis: Redis | undefined;
  log: Logger;
  deps: WorkerBootstrapDeps;
  bootedAt: number;
  heartbeatKeys: string[];
  /** Zoho OAuth scopes Zoho has refused in this process; readiness lists them. */
  zohoScopeHealth: ZohoScopeHealth;
  marketingEventsOutcomeTotal: typeof marketingEventsOutcomeTotal;
  marketingEventsCapiBatchSize: typeof marketingEventsCapiBatchSize;
  webhookWorkers: ReturnType<typeof registerWebhookWorker>;
  mediaWorkers: ReturnType<typeof registerMediaWorkers>;
  emailWorkers: ReturnType<typeof registerEmailWorker>;
  marketingWorkers: ReturnType<typeof registerMarketingWorkers>;
  payoutWorkers: ReturnType<typeof registerPayoutWorkers>;
  complianceWorkers: ReturnType<typeof registerComplianceWorkers>;
  collectionWorkers: ReturnType<typeof registerCollectionWorkers>;
  reofferWorkers: ReturnType<typeof registerReofferWorkers>;
  saleroomWorkers: ReturnType<typeof registerSaleroomWorkers>;
  purgeWorkers: ReturnType<typeof registerPurgeWorkers>;
  alertWorkers: ReturnType<typeof registerAlertWorkers>;
  accountingWorkers: ReturnType<typeof registerAccountingWorkers>;
  failedJobsWatchWorkers: ReturnType<typeof registerFailedJobsWatchWorker>;
  atgSyncWorkers: ReturnType<typeof registerAtgSyncWorker>;
  subjectExportWorkers: ReturnType<typeof registerSubjectExportWorker>;
  cronWorkers: ReturnType<typeof registerCronWorkers>;
  zohoListingWorkers: ReturnType<typeof registerZohoListingWorker>;
  zohoCatalogueWorkers: ReturnType<typeof registerZohoCatalogueWorker>;
  deadLetterQueue: Queue;
  /** Where payout send requests are queued, one job for each. */
  payoutSendQueue: Queue;
  /** Live catalogue sync only: where LAX-side changes queue a re-check of holds. */
  zohoCatalogueRecheckQueue: Queue | null;
  projectorRunner: ReturnType<typeof createProjectorRunner>;
  lotLifecycleConsumer: ReturnType<typeof registerWorkerLotLifecycleConsumer> | null;
  ensureReady: () => Promise<void>;
};

export function createWorkerContainer(): WorkerContainer {
  const env = loadWorkerEnv();
  assertLifecycleExecutionOwner(env);
  if (env.EMAIL_PROVIDER === "postmark" && !env.POSTMARK_SERVER_TOKEN?.trim()) {
    console.error("FATAL: EMAIL_PROVIDER=postmark but POSTMARK_SERVER_TOKEN is empty");
    process.exit(1);
  }
  if (env.SENTRY_DSN_WORKER) {
    initNodeSentry({
      dsn: env.SENTRY_DSN_WORKER,
      appEnv: env.APP_ENV,
      nodeEnv: env.NODE_ENV,
      tracesSampleRate: env.NODE_ENV === "production" ? 0.1 : 1,
    });
  }

  const log = pino({
    level: env.LOG_LEVEL,
    base: { service: "auction-worker", env: env.NODE_ENV },
    timestamp: pino.stdTimeFunctions.isoTime,
  });
  const db = createDb(env.DATABASE_URL_WORKER ?? env.DATABASE_URL);
  const repoFactory = new DrizzleRepositoryFactory(db);
  const repositories = createWorkerRepositories(db, env);
  const crmGateway = env.ZOHO_CRM_SYNC_MODE !== "off" ? createZohoCrmGateway(env) : undefined;
  const crmSyncService =
    env.ZOHO_CRM_SYNC_MODE !== "off" && crmGateway
      ? createCrmSyncService({
          env,
          db,
          linkRepo: repositories.crmRecordLinkRepo,
          gateway: crmGateway,
          log,
        })
      : undefined;
  const exportProviderDeps = createExportProviderDeps(db, env.ATG_SYNC_ENABLED);
  const redis = createRedisClient(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    retryStrategy(times) {
      return Math.min(times * 200, 5000);
    },
  });
  redis.on("error", (err: Error) => {
    log.error({ err }, "redis connection error");
  });
  const bullTelemetry = getBullMqTelemetry("auction-worker");
  const bullConnection = bullTelemetry
    ? { connection: redis, telemetry: bullTelemetry }
    : { connection: redis };
  const queueOpts = (name: QueueName) => createBullQueueOptions(name, bullConnection);
  const uploadStorage = createUploadStorage(env);
  const malwareScanner =
    env.CLAMAV_URL != null
      ? new ClamAvHttpMalwareScanner(env.CLAMAV_URL, (key, max) =>
          uploadStorage.getObjectBytes(key, max),
        )
      : env.CLAMAV_HOST != null
        ? new ClamAvMalwareScanner(env.CLAMAV_HOST, env.CLAMAV_PORT, (key, max) =>
            uploadStorage.getObjectBytes(key, max),
          )
        : new NoOpMalwareScanner();
  if (env.CLAMAV_URL == null && env.CLAMAV_HOST == null) {
    log.warn(
      {
        appEnv: env.APP_ENV,
        scanner: "NoOpMalwareScanner",
      },
      "ClamAV is not configured: Source-of-Funds document uploads will NOT be malware-scanned",
    );
  }
  const imageProcessor = new SharpImageProcessor((err) =>
    log.warn({ err }, "picture main colour could not be read; stored without it"),
  );
  const publicUploadBase =
    env.STORAGE_DRIVER === "s3" && env.S3_BUCKET && env.S3_REGION
      ? (env.S3_PUBLIC_BASE_URL ?? `https://${env.S3_BUCKET}.s3.${env.S3_REGION}.amazonaws.com`)
      : undefined;
  const bootedAt = Date.now();
  const sentryMonitorSlugs = loadSentryMonitorSlugs();
  const reportWorkerJobFailure = createReportWorkerJobFailure(log);

  const heartbeatKeys = listWorkerHeartbeatKeys(queueRuntimeEnvFromWorkerEnv(env));
  async function heartbeat(queue: string) {
    await redis.set(`worker:heartbeat:${queue}`, String(Date.now()), "EX", 600);
  }

  const internalCronSecret = env.CRON_INTERNAL_SECRET ?? "";
  const workerBidding = createWorkerBiddingComposition({
    env,
    db,
    redis,
    repoFactory,
    domainEventSink: repositories.domainEventSink,
  });
  const absenteeReplayPort = createWorkerAbsenteeReplayPort({
    env,
    apiBaseUrl: env.API_INTERNAL_BASE_URL,
    cronSecret: internalCronSecret,
    log,
    localReplay: workerBidding.absenteeReplay,
  });
  const onLotActivated = absenteeReplayPort
    ? (lotId: string) => absenteeReplayPort.replayScheduledForLot(lotId)
    : null;
  const lifecycleExecutor = createWorkerLifecycleExecutor({
    db,
    repos: repositories,
    redis,
    log,
    onLotActivated,
  });
  const workerFinanceServices =
    internalCronSecret.length > 0
      ? createWorkerFinanceServices({
          env,
          log,
          db,
          redis,
          domainEventSink: repositories.domainEventSink,
          repos: repositories,
        })
      : null;
  const financeCronHandlers =
    internalCronSecret.length > 0
      ? createWorkerFinanceCronHandlers({
          env,
          log,
          cronSecret: internalCronSecret,
          db,
          domainEventSink: repositories.domainEventSink,
          repos: repositories,
          redis,
          financeServices: workerFinanceServices,
        })
      : null;
  // Payout sends run on their own queue: the projector feeds it, the worker below sends from it.
  const payoutSendJob = workerFinanceServices?.payoutSend
    ? createPayoutSendJob({
        send: workerFinanceServices.payoutSend,
        paused: () => env.DISABLE_PAYOUT_SETTLEMENT,
      })
    : undefined;
  const payoutSendQueue = new Queue(PAYOUT_SEND_QUEUE_NAME, queueOpts(PAYOUT_SEND_QUEUE_NAME));
  const financeCronDispatch: FinanceCronDispatchContext = {
    env,
    log,
    cronSecret: internalCronSecret,
    handlers: financeCronHandlers,
  };

  assertRuntimeOwnership(
    {
      ...runtimeOwnershipConfigFromWorkerEnv(env),
      workerFinanceCronHandlersReady: financeCronHandlers != null,
    },
    "worker",
  );

  let lotLifecycleConsumer: ReturnType<typeof registerWorkerLotLifecycleConsumer> | null = null;
  if (env.LIFECYCLE_EXECUTION_OWNER === "worker") {
    lotLifecycleConsumer = registerWorkerLotLifecycleConsumer({
      connection: redis,
      executor: lifecycleExecutor,
      log,
      onError: (err) => reportWorkerJobFailure(LOT_LIFECYCLE_QUEUE_NAME, undefined, err),
    });
    log.info("lot-lifecycle execution owner is worker");
  }

  const workerLifecycleHandlersReady =
    env.LIFECYCLE_EXECUTION_OWNER !== "worker" ||
    (lotLifecycleConsumer != null && onLotActivated != null);
  const workerAbsenteeApiRollbackReady =
    env.ABSENTEE_REPLAY_OWNER !== "api_rollback" ||
    (internalCronSecret.trim().length > 0 && env.API_INTERNAL_BASE_URL.trim().length > 0);
  const workerAbsenteeReplayReady = isWorkerAbsenteeReplayReady({
    env,
    cronSecret: internalCronSecret,
    apiBaseUrl: env.API_INTERNAL_BASE_URL,
    localReplayReady: workerBidding.ready,
  });
  const workerBidKycEnforcementReady =
    env.ABSENTEE_REPLAY_OWNER !== "worker" || isWorkerBidKycEnforcementActive(env);

  assertRuntimeOwnership(
    {
      ...runtimeOwnershipConfigFromWorkerEnv(env),
      workerFinanceCronHandlersReady: financeCronHandlers != null,
      workerLifecycleHandlersReady,
      workerAbsenteeReplayReady,
      workerAbsenteeApiRollbackReady,
      workerBidKycEnforcementReady,
    },
    "worker",
  );

  const deps: WorkerBootstrapDeps & {
    lifecycleExecutor: ReturnType<typeof createWorkerLifecycleExecutor>;
  } = {
    env,
    db,
    redis,
    log,
    bullConnection,
    queueOpts,
    uploadStorage,
    malwareScanner,
    imageProcessor,
    publicUploadBase,
    repoFactory,
    uploadValidationRepo: repositories.uploadValidationRepo,
    emailOutboxRepo: repositories.emailOutboxRepo,
    emailAddressLookup: repositories.emailAddressLookup,
    payoutStatementRepo: repositories.payoutStatementRepo,
    profileMarketingReader: repositories.profileMarketingReader,
    marketingEventOutboxWorker: repositories.marketingEventOutboxWorker,
    dataExportRepo: repositories.dataExportRepo,
    staffRoleReader: repositories.staffRoleReader,
    newsletterSignupSyncRepo: repositories.newsletterSignupSyncRepo,
    zohoCampaignsOptOutLiftRepo: repositories.zohoCampaignsOptOutLiftRepo,
    kycRetentionStores: repositories.kycRetentionStores,
    alertRetentionStores: repositories.alertRetentionStores,
    staffOpsRecipientReader: repositories.staffOpsRecipientReader,
    complianceRecipientReader: repositories.complianceRecipientReader,
    mediaAssetProcessorRepo: repositories.mediaAssetProcessorRepo,
    coverAnalysisJobRepo: repositories.coverAnalysisJobRepo,
    coverImageAnalyser: new SharpCoverImageAnalyser(),
    mediaAssetCleanupRepo: repositories.mediaAssetCleanupRepo,
    qrCodeScanPersister: repositories.qrCodeScanPersister,
    qrCodeScanPurgeRepo: repositories.qrCodeScanPurgeRepo,
    enquiryQuarantinePurgeRepo: repositories.enquiryQuarantinePurgeRepo,
    failedJobPayloadPurge: repositories.failedJobPayloadPurge,
    marketingClickIdPurgeRepo: repositories.marketingClickIdPurgeRepo,
    marketingAttributionPurgeRepo: repositories.marketingAttributionPurgeRepo,
    marketingConsentRecordPurgeRepo: repositories.marketingConsentRecordPurgeRepo,
    notificationWriteRepo: repositories.notificationWriteRepo,
    transactionRunner: repositories.transactionRunner,
    adminReviewTaskProjectorRepo: repositories.adminReviewTaskProjectorRepo,
    impersonationSweepRepo: repositories.impersonationSweepRepo,
    legalEntityArchiveCascadeReader: repositories.legalEntityArchiveCascadeReader,
    domainEventSink: repositories.domainEventSink,
    exportProviderDeps,
    sentryMonitorSlugs,
    heartbeat,
    reportWorkerJobFailure,
    financeCronDispatch,
    payoutSendJob,
    lifecycleExecutor,
  };

  const zohoHealth = new DrizzleZohoSyncHealthStore(db);
  setZohoTokenRefreshObserver(new ZohoTokenHealthMonitor({ store: zohoHealth, log }));
  void zohoHealth
    .reportModes(
      { artworkSync: env.ZOHO_ARTWORK_SYNC_MODE, listing: env.ZOHO_ARTWORK_LISTING_MODE },
      new Date(),
    )
    .catch((error: unknown) => log.warn({ err: error }, "zoho_sync_modes_report_failed"));
  const zohoScopeHealth = new ZohoScopeHealth({ log });
  // Live, LAX-side changes re-check the catalogue's holds through a job on its own queue (3.3).
  const zohoCatalogueRecheckQueue =
    env.ZOHO_PRINT_CATALOGUE_MODE === "live"
      ? new Queue(ZOHO_CATALOGUE_SYNC_QUEUE_NAME, bullConnection)
      : null;
  const catalogueRecheck = zohoCatalogueRecheckQueue
    ? createQueueRecheckHook(zohoCatalogueRecheckQueue)
    : undefined;
  const zohoArtworkSync = createZohoArtworkSyncRuntime({
    env,
    db,
    log,
    zohoScopeHealth,
    ...(catalogueRecheck ? { catalogueRecheck } : {}),
  });
  const zohoCatalogueSync = createZohoCatalogueSyncRuntime({
    env,
    db,
    log,
    zohoScopeHealth,
    ...(catalogueRecheck ? { recheck: catalogueRecheck } : {}),
  });
  const zohoArtworkWriteback = createZohoArtworkWriteback({ env, db, log });
  const zohoArtworkListing = createZohoArtworkListing({ env, db, log });
  const zohoArtworkLocation = createZohoArtworkLocation({ env, db, log });
  const zohoFulfilment = createZohoFulfilmentMirror({
    env,
    db,
    log,
    ...(catalogueRecheck ? { catalogueRecheck } : {}),
  });
  // What the catalogue cut-over's scripts check before they write to Zoho (design
  // zoho-catalogue-master 4.3): this worker's print modes, reported from the delivery loop.
  const cutoverModes = new CutoverModeReporter({
    store: new DrizzleZohoCutoverWorkerModes(db),
    modes: workerZohoPrintModes(env),
    startedAt: new Date(bootedAt),
    log,
  });
  const zohoQcReady = createZohoQcReady({ env, log });
  // Books' call budget, rate window and refresh lock. Not the queue connection: that one retries
  // forever, so a Redis outage would hold a send inside its lease instead of refusing it. Here a
  // command fails after two retries and the client sends nothing (it fails closed).
  const booksRedis = env.ZOHO_BOOKS_ORG_CONFIG
    ? createRedisClient(env.REDIS_URL, {
        maxRetriesPerRequest: 2,
        lazyConnect: true,
        retryStrategy: (times) => Math.min(times * 200, 5000),
      })
    : undefined;
  booksRedis?.on("error", (err: Error) => {
    log.error({ err }, "books redis connection error");
  });
  const accounting = createAccountingRuntime({
    env,
    db,
    redis: booksRedis ?? redis,
    log,
    sentryMonitorSlugs,
    storage: uploadStorage,
    // The outbox is built with the email workers below; the sender only queues mail after start-up.
    email: { enqueue: (input) => emailWorkers.emailOutboxService.enqueue(input) },
    domainEventSink: repositories.domainEventSink,
  });
  const zohoCampaignsSuppression = createZohoCampaignsSuppressionRuntime({ env, db, log });
  const webhookProcessorDeps: ProcessInboundWebhookDeps = {
    env,
    log,
    webhookEvents: new DrizzleWebhookEventRepository(db),
    processZohoArtworkNotice: async (notice) => {
      await zohoArtworkSync.jobs.processNotice(notice);
      if (!zohoCatalogueSync.schedule) return;
      // The catalogue dry run reads the same Product; it never fails the artwork notice.
      try {
        await zohoCatalogueSync.jobs.processOriginalNotice(notice);
      } catch (error) {
        log.warn(
          { err: error, productId: notice.productId },
          "zoho catalogue original notice failed",
        );
      }
    },
    processZohoPrintProductNotice: zohoCatalogueSync.jobs.processPrintNotice,
    ...(zohoQcReady
      ? {
          processZohoQcNotice: async (notice) => {
            const result = await zohoQcReady.process(notice);
            log.info({ recordId: notice.recordId, result }, "zoho_qc_notice_processed");
          },
        }
      : {}),
    ...(accounting
      ? {
          processZohoBooksNotice: async (notice) => {
            const outcome = await accounting.statusCheck.recheckFromNotice(notice);
            log.info({ eventKey: notice.eventKey, outcome }, "zoho_books_notice_processed");
          },
        }
      : {}),
    ...(internalCronSecret && workerFinanceServices
      ? {
          syncXeroInvoiceWebhook: async (input) =>
            syncXeroInvoiceWebhookLocal(workerFinanceServices.accountingReplay, input),
        }
      : internalCronSecret
        ? {}
        : {}),
  };

  const zohoStatusNightly = createZohoStatusNightly({
    env,
    db,
    log,
    listingOn: zohoArtworkListing !== undefined,
  });
  const webhookWorkers = registerWebhookWorker({
    ...deps,
    webhookProcessorDeps,
    ...(zohoArtworkSync.scheduleNightly
      ? { runZohoArtworkNightlyCheck: zohoArtworkSync.jobs.runNightlyCheck }
      : {}),
    ...(zohoCampaignsSuppression
      ? { runZohoCampaignsSuppressionSync: zohoCampaignsSuppression }
      : {}),
    ...(zohoStatusNightly
      ? {
          runZohoStatusNightlyCheck: async () => {
            await zohoStatusNightly.run();
          },
        }
      : {}),
    runRegisterLotIntegrityCheck: async () => {
      await checkRegisterLotIntegrity({ reader: new DrizzleRegisterLotIntegrityReader(db), log });
    },
    ...(zohoArtworkListing
      ? {
          runZohoListingNightlyCheck: async () => {
            await zohoArtworkListing.reconcile.run();
          },
        }
      : {}),
    ...(zohoArtworkLocation
      ? {
          runZohoLocationNightlyCheck: async () => {
            await zohoArtworkLocation.reconcile.run();
          },
        }
      : {}),
  });
  const mediaWorkers = registerMediaWorkers(deps);
  const emailWorkers = registerEmailWorker(deps);
  const marketingWorkers = registerMarketingWorkers(deps);
  const payoutWorkers = registerPayoutWorkers(deps);
  const complianceWorkers = registerComplianceWorkers(deps, {
    emailOutboxService: emailWorkers.emailOutboxService,
  });
  const collectionWorkers = registerCollectionWorkers(deps, {
    emailService: emailWorkers.emailOutboxService,
    reader: repositories.collectionNoticeReader,
    collectByReader: repositories.collectByReader,
    notifications: repositories.notificationWriteRepo,
    lotFacts: repositories.collectionLotFacts,
  });
  const reofferClock = createReofferClock({
    db,
    transactionRunner: repositories.transactionRunner,
    domainEventSink: repositories.domainEventSink,
    people: repositories.collectionNoticeReader,
  });
  const reofferWorkers = registerReofferWorkers(deps, {
    ...reofferClock,
    ensureInvoice: workerFinanceServices
      ? (lotId) => workerFinanceServices.ensureLotInvoice(lotId)
      : null,
  });
  const saleroomWorkers = registerSaleroomWorkers(deps, {
    reader: repositories.saleroomSessionOpenSweepReader,
    alerts: new DomainEventSaleroomSessionOpenAlerts(
      repositories.transactionRunner,
      repositories.saleroomSessionOpenSweepReader,
      repositories.domainEventSink,
    ),
    salePastPlannedEndReader: repositories.salePastPlannedEndReader,
    salePastPlannedEndAlerts: new DomainEventSalePastPlannedEndAlerts(
      repositories.transactionRunner,
      repositories.salePastPlannedEndReader,
      repositories.domainEventSink,
    ),
  });
  const purgeWorkers = registerPurgeWorkers(deps, {
    retentionHoldAlerts: new RetentionHoldAlerts({
      emailService: emailWorkers.emailOutboxService,
      complianceRecipients: repositories.complianceRecipientReader,
      adminEmailAddress: env.ADMIN_EMAIL_ADDRESS ?? "admin@lax.bid",
      supportContactEmail: env.EMAIL_REPLY_TO ?? "support@lax.bid",
    }),
  });
  const bidAlerts = createBidAlertRuntime({
    env,
    db,
    email: emailWorkers.emailOutboxService,
    log,
    mediaBaseUrl: publicUploadBase ?? null,
    storage: uploadStorage,
  });
  const alertWorkers = registerAlertWorkers(deps, bidAlerts);
  const accountingWorkers = registerAccountingWorkers(deps, accounting);
  const failedJobsWatchWorkers = registerFailedJobsWatchWorker(
    deps,
    createFailedJobsWatch({ env, db, redis, log }),
  );
  const cronWorkers = registerCronWorkers(deps);
  const zohoListingWorkers = registerZohoListingWorker(
    deps,
    zohoArtworkListing
      ? async () => {
          await zohoArtworkListing.saleStart.run();
        }
      : null,
  );
  const zohoCatalogueWorkers = registerZohoCatalogueWorker(
    deps,
    zohoCatalogueSync.schedule ? zohoCatalogueSync.jobs : null,
  );
  if (zohoCatalogueSync.schedule) {
    void zohoCatalogueSync.jobs
      .seedGauges()
      .catch((error: unknown) => log.warn({ err: error }, "zoho catalogue gauges not seeded"));
  }
  const subjectExportWorkers = registerSubjectExportWorker(deps);
  const atgSyncWorkers = registerAtgSyncWorker(
    deps,
    createAtgSyncRuntime({
      env,
      db,
      domainEvents: repositories.domainEventSink,
      storage: uploadStorage,
      onImageError: (url, err) => {
        log.warn({ err, url }, "ATG image could not be converted");
      },
      onTickError: (saleId, err) => {
        log.warn({ err, saleId }, "ATG tick failed for sale");
        captureBackgroundError("atg-sync-tick", err, { extra: { saleId } });
      },
      onRemoteDates: (saleId, rawDates) => {
        log.info({ saleId, rawDates }, "ATG auction dates as ATG sent them");
      },
      onFeeMismatch: (saleId, message) => {
        log.error({ saleId, message }, "ATG holds different fees from LAX");
        captureBackgroundError("atg-fee-mismatch", new Error(message), { extra: { saleId } });
      },
      onConfigCheck: ({ problems, unavailable, warnings }) => {
        for (const problem of problems) {
          log.error({ problem }, "ATG configuration does not match ATG");
          captureBackgroundError("atg-config-check", new Error(problem));
        }
        for (const warning of warnings) log.warn({ warning }, "ATG configuration differs from ATG");
        for (const note of unavailable) log.warn({ note }, "ATG configuration check skipped");
      },
    }),
  );

  registerWorkerErrorHandlers(
    [
      ...webhookWorkers.errorHandlers,
      ...mediaWorkers.errorHandlers,
      ...emailWorkers.errorHandlers,
      ...marketingWorkers.errorHandlers,
      ...payoutWorkers.errorHandlers,
      ...complianceWorkers.errorHandlers,
      ...collectionWorkers.errorHandlers,
      ...reofferWorkers.errorHandlers,
      ...saleroomWorkers.errorHandlers,
      ...purgeWorkers.errorHandlers,
      ...alertWorkers.errorHandlers,
      ...accountingWorkers.errorHandlers,
      ...failedJobsWatchWorkers.errorHandlers,
      ...cronWorkers.errorHandlers,
      ...zohoListingWorkers.errorHandlers,
      ...zohoCatalogueWorkers.errorHandlers,
      ...atgSyncWorkers.errorHandlers,
      ...subjectExportWorkers.errorHandlers,
    ],
    log,
  );

  const deadLetterQueue = new Queue(DEAD_LETTER_QUEUE_NAME, queueOpts(DEAD_LETTER_QUEUE_NAME));
  registerDlqHandlers(
    [
      ...emailWorkers.dlqHandlers,
      ...payoutWorkers.dlqHandlers,
      ...complianceWorkers.dlqHandlers,
      ...subjectExportWorkers.dlqHandlers,
      ...marketingWorkers.dlqHandlers,
      ...(lotLifecycleConsumer?.dlqHandlers ?? []),
    ],
    (name) => QUEUE_REGISTRY[name],
    {
      dlqQueue: deadLetterQueue,
      db,
      logError: (message, context) => log.error(context, message),
    },
  );

  void Promise.all([
    heartbeat("webhook-events"),
    heartbeat("validate-upload"),
    heartbeat("process-image"),
    heartbeat("cover-analysis"),
    heartbeat("image-cleanup"),
    heartbeat("qr-code-scan"),
    heartbeat("gc-pending-uploads"),
    heartbeat("email"),
    ...(lotLifecycleConsumer ? [heartbeat("lot-lifecycle")] : []),
    heartbeat("marketing-sync"),
    ...(isMarketingEventsEnabled(env) ? [heartbeat("marketing-events")] : []),
    heartbeat("collection-reminders"),
    heartbeat("reoffer-sweep"),
    heartbeat("saleroom-session-open-sweep"),
    heartbeat("payout-statements"),
    heartbeat("payout-preparation"),
    heartbeat("payout-send"),
    heartbeat("payout-send-sweep"),
    heartbeat("payout-send-reconcile"),
    heartbeat("legal-entity-archive"),
    heartbeat("impersonation-sweeper"),
    ...(env.CRON_INTERNAL_SECRET
      ? [
          heartbeat("payout-settlement"),
          heartbeat("stale-submission-draft-reminders"),
          heartbeat("consignment-agreement-reminders"),
          heartbeat("payment-reminders"),
          heartbeat("watched-lot-reminders"),
          heartbeat("staff-role-expiry"),
          heartbeat("private-sale-settlement-follow-ups"),
          heartbeat("stripe-refund-reconcile"),
          heartbeat("consignment-thread-sweep"),
          heartbeat("lot-lifecycle-tick"),
          heartbeat("expire-stale-payments"),
          heartbeat("retry-xero-webhook-failures"),
          heartbeat("retry-xero-stripe-capture-sync"),
          heartbeat("retry-xero-invoice-creation"),
          heartbeat("retry-refund-reconciles"),
          heartbeat("refresh-xero-tokens"),
          heartbeat("process-notification-outbox"),
          heartbeat("ensure-lot-invoices"),
        ]
      : []),
  ]);

  const adminPayoutsUrl = `${env.WEB_ORIGIN.replace(/\/$/, "")}/admin/payouts`;
  const adminEmailAddress = env.ADMIN_EMAIL_ADDRESS ?? "admin@lax.bid";
  const shopIdentityProjection = new ShopIdentityProjectionService(db);
  const webPublicCacheInvalidator = webPublicCacheInvalidatorFromEnv(env);
  const webPublicCacheReader = new DrizzleWebPublicCacheReader(db);
  const webPublicCache =
    webPublicCacheInvalidator === noopWebPublicCacheInvalidator
      ? undefined
      : {
          invalidator: webPublicCacheInvalidator,
          lotSaleId: (lotId: string) => webPublicCacheReader.lotSaleId(lotId),
          latestEventId: () => webPublicCacheReader.latestEventId(),
        };
  const relayLagWatch = createRelayLagWatch({ now: () => new Date() });
  const projectorRunner = createProjectorRunner({
    transactionRunner: repositories.transactionRunner,
    notificationWriteRepo: repositories.notificationWriteRepo,
    log,
    heartbeat: async () => {
      await heartbeat("domain-events");
      await cutoverModes.beat(new Date());
    },
    relayIdentityOutbox: async () => {
      await runIdentityOutboxRelayJob({
        identityOutboxRelayRepo: repositories.identityOutboxRelayRepo,
        log,
        observer: subjectExportWorkers.relayObserver,
        lagWatch: relayLagWatch,
      });
    },
    buildContext: () => ({
      projectorStateRepo: repositories.projectorStateRepo,
      domainEventReader: repositories.domainEventReader,
      projectorFailureRecorder: repositories.projectorFailureRecorder,
      transactionRunner: repositories.transactionRunner,
      notificationWriteRepo: repositories.notificationWriteRepo,
      adminReviewTaskProjectorRepo: repositories.adminReviewTaskProjectorRepo,
      notificationFanoutReader: repositories.notificationFanoutReader,
      adminImpersonationNotifyReader: repositories.adminImpersonationNotifyReader,
      paymentRefundNotifyReader: repositories.paymentRefundNotifyReader,
      collectionNoticeReader: repositories.collectionNoticeReader,
      collectionOrganizer: {
        email: env.COLLECTION_ORGANIZER_EMAIL,
        name: env.COLLECTION_ORGANIZER_NAME,
      },
      payoutTransferFailedNotifyReader: repositories.payoutTransferFailedNotifyReader,
      ...(payoutSendJob
        ? {
            payoutSendFeed: {
              gate: () => payoutSendJob.gate(),
              // One job for each request, named by its event so a later request for the same
              // payout is never dropped as a duplicate of one still on the queue.
              enqueue: async ({ payoutId, eventId }) => {
                await payoutSendQueue.add(
                  "payout-send",
                  { payoutId, eventId },
                  { jobId: `payout-send-${eventId}` },
                );
              },
            },
          }
        : {}),
      clearArtistBlocksRepo: repositories.clearArtistBlocksRepo,
      zohoCampaignsOptOutLiftRepo: repositories.zohoCampaignsOptOutLiftRepo,
      ensurePersonalLegalEntity: repositories.ensurePersonalLegalEntity,
      laxAuctionsUseIn: (tx) => ({
        use: new DrizzleLaxAuctionsUseRepository(tx),
        accounts: new DrizzleLaxAuctionsMergeAccountReader(tx),
      }),
      sourceOfFundsSettlementReader: repositories.sourceOfFundsSettlementReader,
      sourceOfFundsBuyerReader: repositories.sourceOfFundsBuyerReader,
      sourceOfFundsDocumentsTaskRepo: repositories.sourceOfFundsDocumentsTaskRepo,
      sourceOfFundsDocumentReviewRepo: repositories.sourceOfFundsDocumentReviewRepo,
      sourceOfFundsReviewResolutionRepo: repositories.sourceOfFundsReviewResolutionRepo,
      lotNotifyReader: repositories.lotNotifyReader,
      ...(bidAlerts.mode !== "off" ? { bidAlerts: bidAlerts.matching } : {}),
      unsoldChoiceDeadlines: new UnsoldChoiceDeadlineRecorder(
        new DrizzleUnsoldChoiceDeadlineStore(db),
      ),
      unsoldFollowUps: new UnsoldFollowUpOpener(new DrizzleUnsoldLotFollowUpRepository(db)),
      env,
      db,
      deliveryRepo: repositories.domainEventDeliveryRepo,
      crmRecordLinkRepo: repositories.crmRecordLinkRepo,
      crmSyncService,
      ...(zohoArtworkWriteback ? { zohoArtworkWriteback } : {}),
      ...(zohoArtworkListing ? { zohoArtworkListing: zohoArtworkListing.writeback } : {}),
      ...(zohoArtworkLocation ? { zohoArtworkLocation: zohoArtworkLocation.writeback } : {}),
      ...(zohoFulfilment ? { zohoFulfilment } : {}),
      ...(accounting ? { accounting } : {}),
      artworkOfferLock: new BidOfferLockRecorder(
        new ArtworkOfferLock(new DrizzleArtworkRegisterRepository(db)),
        new DrizzleLotRegisterLinkReader(db),
      ),
      log,
      emailService: emailWorkers.emailOutboxService,
      supportContactEmail: env.EMAIL_REPLY_TO ?? "support@lax.bid",
      adminPayoutsUrl,
      adminEmailAddress,
      webOrigin: env.WEB_ORIGIN,
      ...(webPublicCache ? { webPublicCache } : {}),
      laxAdminUrl: env.LAX_ADMIN_PUBLIC_URL,
      staffOpsRecipientReader: repositories.staffOpsRecipientReader,
      complianceRecipientReader: repositories.complianceRecipientReader,
      shopIdentityProjection,
      ...(workerFinanceServices
        ? {
            xeroLiveExecutorPorts: createXeroLiveExecutorPortsFromStack(
              workerFinanceServices.xeroStack,
              async (lotId) => {
                await workerFinanceServices.ensureLotInvoice(lotId);
              },
            ),
            ensureLotInvoice: async (lotId: string) => {
              await workerFinanceServices.ensureLotInvoice(lotId);
            },
            syncXeroPayoutBill: async (payoutId: string) => {
              const ports = createXeroLiveExecutorPortsFromStack(
                workerFinanceServices.xeroStack,
                async (lotId) => {
                  await workerFinanceServices.ensureLotInvoice(lotId);
                },
              );
              try {
                await ports.syncPayoutBill(payoutId);
                return true;
              } catch {
                return false;
              }
            },
          }
        : {}),
    }),
  });

  return {
    env,
    db,
    redis,
    booksRedis,
    log,
    deps,
    bootedAt,
    heartbeatKeys,
    zohoScopeHealth,
    marketingEventsOutcomeTotal,
    marketingEventsCapiBatchSize,
    webhookWorkers,
    mediaWorkers,
    emailWorkers,
    marketingWorkers,
    payoutWorkers,
    complianceWorkers,
    collectionWorkers,
    reofferWorkers,
    saleroomWorkers,
    purgeWorkers,
    alertWorkers,
    accountingWorkers,
    failedJobsWatchWorkers,
    cronWorkers,
    zohoListingWorkers,
    zohoCatalogueWorkers,
    atgSyncWorkers,
    subjectExportWorkers,
    deadLetterQueue,
    payoutSendQueue,
    zohoCatalogueRecheckQueue,
    projectorRunner,
    lotLifecycleConsumer,
    ensureReady: async () => {
      // Refuses live writes without an expected org, then checks the connected org matches it.
      await assertZohoCrmOrgEnvironment(env);
      const recordingFrom = checkLaxAuctionsRecordingFrom(
        env.LAX_AUCTIONS_RECORDING_FROM,
        new Date(),
      );
      if (recordingFrom.problem) throw new Error(recordingFrom.problem);
    },
  };
}

/** Close Books' Redis connection; one that never connected (lazy) is dropped, not asked to quit. */
export async function closeBooksRedis(booksRedis: Redis | undefined): Promise<void> {
  if (!booksRedis) return;
  try {
    if (booksRedis.status === "wait") booksRedis.disconnect();
    else await booksRedis.quit();
  } catch {
    booksRedis.disconnect();
  }
}

export async function shutdownWorkerContainer(
  container: WorkerContainer,
  signal: NodeJS.Signals,
  closeServer: () => Promise<void>,
): Promise<void> {
  const { log, marketingWorkers, redis, booksRedis, db } = container;
  log.info({ signal }, "draining worker");
  const timeout = setTimeout(() => process.exit(1), 30_000);
  timeout.unref();
  await marketingWorkers
    .drainMarketingPipeline()
    .then(() =>
      Promise.allSettled([
        container.webhookWorkers.close(),
        container.mediaWorkers.close(),
        container.emailWorkers.close(),
        marketingWorkers.close(),
        container.payoutWorkers.close(),
        container.complianceWorkers.close(),
        container.collectionWorkers.close(),
        container.reofferWorkers.close(),
        container.saleroomWorkers.close(),
        container.purgeWorkers.close(),
        container.alertWorkers.close(),
        container.accountingWorkers.close(),
        container.failedJobsWatchWorkers.close(),
        container.cronWorkers.close(),
        container.zohoListingWorkers.close(),
        container.zohoCatalogueWorkers.close(),
        container.atgSyncWorkers.close(),
        container.subjectExportWorkers.close(),
        container.lotLifecycleConsumer?.close(),
        container.deadLetterQueue.close(),
        container.payoutSendQueue.close(),
        container.zohoCatalogueRecheckQueue?.close(),
        container.projectorRunner.stop(),
      ]),
    )
    .then(() => closeBooksRedis(booksRedis))
    .then(() => redis.quit())
    .then(() => closeDb(db))
    .finally(async () => {
      await closeServer();
      clearTimeout(timeout);
      process.exit(0);
    });
}
