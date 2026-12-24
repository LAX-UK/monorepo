import { pruneAlertRetention } from "@auction/alerts";
import {
  PURGE_ALERT_RETENTION_QUEUE_NAME,
  PURGE_BID_LARGE_CONFIRMATIONS_QUEUE_NAME,
  PURGE_COLLECTION_HANDOVER_QUEUE_NAME,
  PURGE_EMAIL_SNAPSHOTS_QUEUE_NAME,
  PURGE_ENQUIRY_INBOUND_QUARANTINE_QUEUE_NAME,
  PURGE_FAILED_JOB_PAYLOADS_QUEUE_NAME,
  PURGE_KYC_RETENTION_QUEUE_NAME,
  PURGE_QR_CODE_SCANS_QUEUE_NAME,
} from "@auction/queues";
import { Queue, Worker } from "bullmq";
import { purgeBidLargeConfirmations } from "../jobs/purge-bid-large-confirmations.js";
import { purgeCollectionHandoverRecords } from "../jobs/purge-collection-handover-records.js";
import { purgeEmailSnapshots } from "../jobs/purge-email-snapshots.js";
import {
  ENQUIRY_QUARANTINE_PURGE_PATTERN,
  ENQUIRY_QUARANTINE_PURGE_TIME_ZONE,
  purgeEnquiryInboundQuarantine,
} from "../jobs/purge-enquiry-inbound-quarantine.js";
import {
  FAILED_JOB_PAYLOADS_PURGE_JOB_ID,
  FAILED_JOB_PAYLOADS_PURGE_PATTERN,
  FAILED_JOB_PAYLOADS_PURGE_TIME_ZONE,
  purgeFailedJobPayloads,
} from "../jobs/purge-failed-job-payloads.js";
import { purgeKycRetentionJob } from "../jobs/purge-kyc-retention.js";
import { purgeQrCodeScans } from "../jobs/purge-qr-code-scans.js";
import { withSentryCronMonitor } from "../lib/sentry-cron.js";
import type { IRetentionHoldAlerts } from "../retention/kyc-retention-hold-alert.js";
import type { WorkerBootstrapDeps, WorkerErrorHandlerEntry } from "./types.js";
import { closeAll } from "./worker-utils.js";

export type PurgeWorkersHandle = {
  errorHandlers: WorkerErrorHandlerEntry[];
  close: () => Promise<void>;
};

export function registerPurgeWorkers(
  deps: WorkerBootstrapDeps,
  options: { retentionHoldAlerts: IRetentionHoldAlerts },
): PurgeWorkersHandle {
  const {
    env,
    log,
    bullConnection,
    queueOpts,
    qrCodeScanPurgeRepo,
    enquiryQuarantinePurgeRepo,
    failedJobPayloadPurge,
    kycRetentionStores,
    alertRetentionStores,
    uploadStorage,
    transactionRunner,
    sentryMonitorSlugs,
    reportWorkerJobFailure,
  } = deps;

  const purgeQrCodeScansQueue = new Queue(
    PURGE_QR_CODE_SCANS_QUEUE_NAME,
    queueOpts(PURGE_QR_CODE_SCANS_QUEUE_NAME),
  );
  const purgeQrCodeScansWorker = new Worker(
    PURGE_QR_CODE_SCANS_QUEUE_NAME,
    async () => {
      await withSentryCronMonitor("purge-qr-code-scans", sentryMonitorSlugs, async () => {
        const { deleted } = await purgeQrCodeScans({
          qrCodeScanPurgeRepo,
          log,
          retentionDays: env.QR_SCAN_RETENTION_DAYS,
        });
        log.info(
          { deleted, retentionDays: env.QR_SCAN_RETENTION_DAYS },
          "purge-qr-code-scans: done",
        );
      });
    },
    bullConnection,
  );
  purgeQrCodeScansWorker.on("failed", (job, err) => {
    reportWorkerJobFailure(PURGE_QR_CODE_SCANS_QUEUE_NAME, job, err);
  });
  void purgeQrCodeScansQueue.add(
    "purge",
    {},
    {
      jobId: "purge-qr-code-scans-daily",
      repeat: { every: 24 * 60 * 60 * 1000 },
      removeOnComplete: 5,
    },
  );

  // Quarantined inbound enquiry mail is kept 30 days (`purge_at`), reviewed or not.
  const purgeEnquiryQuarantineQueue = new Queue(
    PURGE_ENQUIRY_INBOUND_QUARANTINE_QUEUE_NAME,
    queueOpts(PURGE_ENQUIRY_INBOUND_QUARANTINE_QUEUE_NAME),
  );
  const purgeEnquiryQuarantineWorker = new Worker(
    PURGE_ENQUIRY_INBOUND_QUARANTINE_QUEUE_NAME,
    async () => {
      await withSentryCronMonitor(
        "purge-enquiry-inbound-quarantine",
        sentryMonitorSlugs,
        async () => {
          await purgeEnquiryInboundQuarantine({ repository: enquiryQuarantinePurgeRepo, log });
        },
      );
    },
    bullConnection,
  );
  purgeEnquiryQuarantineWorker.on("failed", (job, err) => {
    reportWorkerJobFailure(PURGE_ENQUIRY_INBOUND_QUARANTINE_QUEUE_NAME, job, err);
  });
  void purgeEnquiryQuarantineQueue.add(
    "purge",
    {},
    {
      jobId: "purge-enquiry-inbound-quarantine-daily",
      repeat: {
        pattern: ENQUIRY_QUARANTINE_PURGE_PATTERN,
        tz: ENQUIRY_QUARANTINE_PURGE_TIME_ZONE,
      },
      removeOnComplete: 5,
    },
  );

  const purgeKycRetentionQueue = new Queue(
    PURGE_KYC_RETENTION_QUEUE_NAME,
    queueOpts(PURGE_KYC_RETENTION_QUEUE_NAME),
  );
  const purgeKycRetentionWorker = new Worker(
    PURGE_KYC_RETENTION_QUEUE_NAME,
    async () => {
      await withSentryCronMonitor("purge-kyc-retention", sentryMonitorSlugs, async () => {
        await purgeKycRetentionJob({
          stores: kycRetentionStores,
          storage: uploadStorage,
          log,
          dryRun: !env.KYC_RETENTION_PURGE_ENABLED,
          privateSaleRetentionYears: env.PRIVATE_SALE_RECORD_RETENTION_YEARS,
          alerts: options.retentionHoldAlerts,
        });
      });
    },
    bullConnection,
  );
  purgeKycRetentionWorker.on("failed", (job, err) => {
    reportWorkerJobFailure(PURGE_KYC_RETENTION_QUEUE_NAME, job, err);
  });
  void purgeKycRetentionQueue.add(
    "purge",
    {},
    {
      jobId: "purge-kyc-retention-daily",
      repeat: { every: 24 * 60 * 60 * 1000 },
      removeOnComplete: 5,
    },
  );

  // Bid's alert sign-ups and logs, pruned by the shared rules in @auction/alerts.
  const purgeAlertRetentionQueue = new Queue(
    PURGE_ALERT_RETENTION_QUEUE_NAME,
    queueOpts(PURGE_ALERT_RETENTION_QUEUE_NAME),
  );
  const purgeAlertRetentionWorker = new Worker(
    PURGE_ALERT_RETENTION_QUEUE_NAME,
    async () => {
      await withSentryCronMonitor("purge-alert-retention", sentryMonitorSlugs, async () => {
        await pruneAlertRetention({
          stores: alertRetentionStores,
          log,
          dryRun: !env.ALERT_RETENTION_PURGE_ENABLED,
        });
      });
    },
    bullConnection,
  );
  purgeAlertRetentionWorker.on("failed", (job, err) => {
    reportWorkerJobFailure(PURGE_ALERT_RETENTION_QUEUE_NAME, job, err);
  });
  void purgeAlertRetentionQueue.add(
    "purge",
    {},
    {
      jobId: "purge-alert-retention-daily",
      repeat: { every: 24 * 60 * 60 * 1000 },
      removeOnComplete: 5,
    },
  );

  // The kept record of who collected works, cleared once its retention has passed.
  const purgeCollectionHandoverQueue = new Queue(
    PURGE_COLLECTION_HANDOVER_QUEUE_NAME,
    queueOpts(PURGE_COLLECTION_HANDOVER_QUEUE_NAME),
  );
  const purgeCollectionHandoverWorker = new Worker(
    PURGE_COLLECTION_HANDOVER_QUEUE_NAME,
    async () => {
      await withSentryCronMonitor("purge-collection-handover", sentryMonitorSlugs, async () => {
        await purgeCollectionHandoverRecords({
          transactionRunner,
          retentionYears: env.COLLECTION_HANDOVER_RETENTION_YEARS,
          log,
        });
      });
    },
    bullConnection,
  );
  purgeCollectionHandoverWorker.on("failed", (job, err) => {
    reportWorkerJobFailure(PURGE_COLLECTION_HANDOVER_QUEUE_NAME, job, err);
  });
  void purgeCollectionHandoverQueue.add(
    "purge",
    {},
    {
      jobId: "purge-collection-handover-daily",
      repeat: { every: 24 * 60 * 60 * 1000 },
      removeOnComplete: 5,
    },
  );

  // The recipient address and variables kept on finished mail, cleared once their 30 days are up.
  const purgeEmailSnapshotsQueue = new Queue(
    PURGE_EMAIL_SNAPSHOTS_QUEUE_NAME,
    queueOpts(PURGE_EMAIL_SNAPSHOTS_QUEUE_NAME),
  );
  const purgeEmailSnapshotsWorker = new Worker(
    PURGE_EMAIL_SNAPSHOTS_QUEUE_NAME,
    async () => {
      await withSentryCronMonitor("purge-email-snapshots", sentryMonitorSlugs, async () => {
        await purgeEmailSnapshots({ transactionRunner, log });
      });
    },
    bullConnection,
  );
  purgeEmailSnapshotsWorker.on("failed", (job, err) => {
    reportWorkerJobFailure(PURGE_EMAIL_SNAPSHOTS_QUEUE_NAME, job, err);
  });
  void purgeEmailSnapshotsQueue.add(
    "purge",
    {},
    {
      jobId: "purge-email-snapshots-daily",
      repeat: { every: 24 * 60 * 60 * 1000 },
      removeOnComplete: 5,
    },
  );

  // Used large-bid confirmation token ids, deleted once the token expired long ago (replay is
  // impossible by then). The table has no expiry column, so the cut-off is used_at + TTL + margin.
  const purgeBidLargeConfirmationsQueue = new Queue(
    PURGE_BID_LARGE_CONFIRMATIONS_QUEUE_NAME,
    queueOpts(PURGE_BID_LARGE_CONFIRMATIONS_QUEUE_NAME),
  );
  const purgeBidLargeConfirmationsWorker = new Worker(
    PURGE_BID_LARGE_CONFIRMATIONS_QUEUE_NAME,
    async () => {
      await withSentryCronMonitor("purge-bid-large-confirmations", sentryMonitorSlugs, async () => {
        await purgeBidLargeConfirmations({ transactionRunner, log });
      });
    },
    bullConnection,
  );
  purgeBidLargeConfirmationsWorker.on("failed", (job, err) => {
    reportWorkerJobFailure(PURGE_BID_LARGE_CONFIRMATIONS_QUEUE_NAME, job, err);
  });
  void purgeBidLargeConfirmationsQueue.add(
    "purge",
    {},
    {
      jobId: "purge-bid-large-confirmations-daily",
      repeat: { every: 24 * 60 * 60 * 1000 },
      removeOnComplete: 5,
    },
  );

  // The stored payload of retried and discarded failed jobs, cleared after 90 days.
  const purgeFailedJobPayloadsQueue = new Queue(
    PURGE_FAILED_JOB_PAYLOADS_QUEUE_NAME,
    queueOpts(PURGE_FAILED_JOB_PAYLOADS_QUEUE_NAME),
  );
  const purgeFailedJobPayloadsWorker = new Worker(
    PURGE_FAILED_JOB_PAYLOADS_QUEUE_NAME,
    async () => {
      await withSentryCronMonitor("purge-failed-job-payloads", sentryMonitorSlugs, async () => {
        await purgeFailedJobPayloads({ purge: failedJobPayloadPurge, log });
      });
    },
    bullConnection,
  );
  purgeFailedJobPayloadsWorker.on("failed", (job, err) => {
    reportWorkerJobFailure(PURGE_FAILED_JOB_PAYLOADS_QUEUE_NAME, job, err);
  });
  // The daily run is now a fixed 02:00 UTC cron. The earlier every-24h repeat is removed so the two
  // schedules never both run.
  void purgeFailedJobPayloadsQueue
    .removeRepeatable("purge", { every: 24 * 60 * 60 * 1000 }, FAILED_JOB_PAYLOADS_PURGE_JOB_ID)
    .catch((err: unknown) => {
      log.warn({ err }, "could not remove the every-24h purge-failed-job-payloads repeat");
    });
  void purgeFailedJobPayloadsQueue.add(
    "purge",
    {},
    {
      jobId: FAILED_JOB_PAYLOADS_PURGE_JOB_ID,
      repeat: {
        pattern: FAILED_JOB_PAYLOADS_PURGE_PATTERN,
        tz: FAILED_JOB_PAYLOADS_PURGE_TIME_ZONE,
      },
      removeOnComplete: 5,
    },
  );

  return {
    errorHandlers: [
      {
        worker: purgeBidLargeConfirmationsWorker,
        queue: PURGE_BID_LARGE_CONFIRMATIONS_QUEUE_NAME,
      },
      { worker: purgeFailedJobPayloadsWorker, queue: PURGE_FAILED_JOB_PAYLOADS_QUEUE_NAME },
      { worker: purgeEmailSnapshotsWorker, queue: PURGE_EMAIL_SNAPSHOTS_QUEUE_NAME },
      { worker: purgeCollectionHandoverWorker, queue: PURGE_COLLECTION_HANDOVER_QUEUE_NAME },
      { worker: purgeQrCodeScansWorker, queue: PURGE_QR_CODE_SCANS_QUEUE_NAME },
      {
        worker: purgeEnquiryQuarantineWorker,
        queue: PURGE_ENQUIRY_INBOUND_QUARANTINE_QUEUE_NAME,
      },
      { worker: purgeKycRetentionWorker, queue: PURGE_KYC_RETENTION_QUEUE_NAME },
      { worker: purgeAlertRetentionWorker, queue: PURGE_ALERT_RETENTION_QUEUE_NAME },
    ],
    close: () =>
      closeAll([
        purgeBidLargeConfirmationsWorker,
        purgeBidLargeConfirmationsQueue,
        purgeFailedJobPayloadsWorker,
        purgeFailedJobPayloadsQueue,
        purgeEmailSnapshotsWorker,
        purgeEmailSnapshotsQueue,
        purgeCollectionHandoverWorker,
        purgeCollectionHandoverQueue,
        purgeQrCodeScansWorker,
        purgeQrCodeScansQueue,
        purgeEnquiryQuarantineWorker,
        purgeEnquiryQuarantineQueue,
        purgeKycRetentionWorker,
        purgeKycRetentionQueue,
        purgeAlertRetentionWorker,
        purgeAlertRetentionQueue,
      ]),
  };
}
