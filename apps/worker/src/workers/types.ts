import type { AlertRetentionStore } from "@auction/alerts";
import type { createDb } from "@auction/db";
import type { IExportProviderDeps } from "@auction/exports/providers";
import type { CoverImageAnalyser } from "@auction/image-processing";
import type { IMarketingProfileReader } from "@auction/marketing-events";
import type {
  IFailedJobPayloadPurge,
  INotificationWriteRepository,
  IQrCodeScanPersister,
  IRepositoryFactory,
  IStaffRoleAssignmentReader,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import type { QueueName } from "@auction/queues";
import type { QueueOptions, WorkerOptions } from "bullmq";
import type { Redis } from "ioredis";
import type { Logger } from "pino";
import type { WorkerEnv } from "../env.js";
import type { IAdminReviewTaskProjectorRepository } from "../interfaces/admin-review-task-projector.repository.js";
import type { IComplianceRecipientReader } from "../interfaces/compliance-recipient.reader.js";
import type { ICoverAnalysisJobRepository } from "../interfaces/cover-analysis-job.repository.js";
import type { IDataExportJobRepository } from "../interfaces/data-export.repository.js";
import type { IEmailOutboxRepository } from "../interfaces/email-outbox.repository.js";
import type { IEmailAddressLookup } from "../interfaces/email-provider-suppression.js";
import type { IEnquiryQuarantinePurgeRepository } from "../interfaces/enquiry-quarantine-purge.repository.js";
import type { IImpersonationSweepRepository } from "../interfaces/impersonation-sweep.repository.js";
import type { IKycRetentionSubjectStore } from "../interfaces/kyc-retention-subject.store.js";
import type { ILegalEntityArchiveCascadeReader } from "../interfaces/legal-entity-archive-cascade.reader.js";
import type { IMarketingAttributionPurgeRepository } from "../interfaces/marketing-attribution-purge.repository.js";
import type { IMarketingClickIdPurgeRepository } from "../interfaces/marketing-click-id-purge.repository.js";
import type { IMarketingConsentRecordPurgeRepository } from "../interfaces/marketing-consent-record-purge.repository.js";
import type { IMarketingEventOutboxWorker } from "../interfaces/marketing-event-outbox.worker.js";
import type { IMediaAssetCleanupRepository } from "../interfaces/media-asset-cleanup.repository.js";
import type { IMediaAssetProcessorRepository } from "../interfaces/media-asset-processor.repository.js";
import type { INewsletterSignupSyncRepository } from "../interfaces/newsletter-signup-sync.repository.js";
import type { IPayoutStatementRepository } from "../interfaces/payout-statement.repository.js";
import type { IQrCodeScanPurgeRepository } from "../interfaces/qr-code-scan-purge.repository.js";
import type { IStaffOpsRecipientReader } from "../interfaces/staff-ops-recipient.reader.js";
import type { IUploadValidationRepository } from "../interfaces/upload-validation.repository.js";
import type { IWorkerDomainEventSink } from "../interfaces/worker-domain-event-sink.js";
import type { IZohoCampaignsOptOutLiftRepository } from "../interfaces/zoho-campaigns-suppression.repository.js";
import type { IMalwareScanner } from "../lib/malware-scanner.js";
import type { SharpImageProcessor } from "../lib/sharp-image-processor.js";
import type { createUploadStorage } from "../lib/upload-storage.js";

export type WorkerDb = ReturnType<typeof createDb>;

export type WorkerErrorHandlerEntry = { worker: import("bullmq").Worker; queue: string };

export type DlqHandlerEntry = { name: QueueName; worker: import("bullmq").Worker };

export type BullConnection = WorkerOptions;

export type WorkerBootstrapDeps = {
  env: WorkerEnv;
  db: WorkerDb;
  redis: Redis;
  log: Logger;
  bullConnection: BullConnection;
  queueOpts: (name: QueueName) => QueueOptions;
  uploadStorage: ReturnType<typeof createUploadStorage>;
  malwareScanner: IMalwareScanner;
  imageProcessor: SharpImageProcessor;
  publicUploadBase: string | undefined;
  repoFactory: IRepositoryFactory;
  uploadValidationRepo: IUploadValidationRepository;
  emailOutboxRepo: IEmailOutboxRepository;
  emailAddressLookup: IEmailAddressLookup;
  payoutStatementRepo: IPayoutStatementRepository;
  profileMarketingReader: IMarketingProfileReader;
  marketingEventOutboxWorker: IMarketingEventOutboxWorker;
  dataExportRepo: IDataExportJobRepository;
  staffRoleReader: IStaffRoleAssignmentReader;
  newsletterSignupSyncRepo: INewsletterSignupSyncRepository;
  zohoCampaignsOptOutLiftRepo: IZohoCampaignsOptOutLiftRepository;
  kycRetentionStores: readonly IKycRetentionSubjectStore[];
  alertRetentionStores: readonly AlertRetentionStore[];
  staffOpsRecipientReader: IStaffOpsRecipientReader;
  complianceRecipientReader: IComplianceRecipientReader;
  mediaAssetProcessorRepo: IMediaAssetProcessorRepository;
  coverAnalysisJobRepo: ICoverAnalysisJobRepository;
  coverImageAnalyser: CoverImageAnalyser;
  mediaAssetCleanupRepo: IMediaAssetCleanupRepository;
  qrCodeScanPersister: IQrCodeScanPersister;
  qrCodeScanPurgeRepo: IQrCodeScanPurgeRepository;
  enquiryQuarantinePurgeRepo: IEnquiryQuarantinePurgeRepository;
  failedJobPayloadPurge: IFailedJobPayloadPurge;
  marketingClickIdPurgeRepo: IMarketingClickIdPurgeRepository;
  marketingAttributionPurgeRepo: IMarketingAttributionPurgeRepository;
  marketingConsentRecordPurgeRepo: IMarketingConsentRecordPurgeRepository;
  notificationWriteRepo: INotificationWriteRepository;
  transactionRunner: ITransactionRunner;
  adminReviewTaskProjectorRepo: IAdminReviewTaskProjectorRepository;
  impersonationSweepRepo: IImpersonationSweepRepository;
  legalEntityArchiveCascadeReader: ILegalEntityArchiveCascadeReader;
  domainEventSink: IWorkerDomainEventSink;
  exportProviderDeps: IExportProviderDeps;
  sentryMonitorSlugs: Record<string, string>;
  heartbeat: (queue: string) => Promise<void>;
  reportWorkerJobFailure: (queue: string, job: { id?: string } | undefined, err: Error) => void;
  financeCronDispatch: import("../finance/finance-cron-dispatch.js").FinanceCronDispatchContext;
  /** Sends one payout's transfers for the `payout-send` queue; absent where the worker cannot. */
  payoutSendJob?: import("../finance/payout-send-job.js").PayoutSendJob | undefined;
};
