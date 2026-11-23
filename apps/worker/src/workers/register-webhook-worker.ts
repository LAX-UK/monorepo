import {
  WEBHOOK_EVENTS_QUEUE_NAME,
  WEBHOOK_EVENT_DRAIN_JOB_NAME,
  type WebhookEventsJobData,
} from "@auction/queues";
import { Queue, Worker } from "bullmq";
import {
  type ProcessInboundWebhookDeps,
  drainUnprocessedWebhookEvents,
  processInboundWebhookEvent,
} from "../jobs/process-inbound-webhook-event.js";
import {
  REGISTER_LOT_INTEGRITY_JOB_NAME,
  REGISTER_LOT_INTEGRITY_PATTERN,
  REGISTER_LOT_INTEGRITY_TIME_ZONE,
} from "../jobs/register-lot-integrity-check.job.js";
import {
  ZOHO_ARTWORK_NIGHTLY_JOB_NAME,
  ZOHO_ARTWORK_NIGHTLY_MONITOR_KEY,
  ZOHO_ARTWORK_NIGHTLY_PATTERN,
  ZOHO_ARTWORK_NIGHTLY_TIME_ZONE,
} from "../jobs/zoho-artwork-sync.job.js";
import {
  ZOHO_CAMPAIGNS_SUPPRESSION_JOB_NAME,
  ZOHO_CAMPAIGNS_SUPPRESSION_PATTERN,
  ZOHO_CAMPAIGNS_SUPPRESSION_TIME_ZONE,
} from "../jobs/zoho-campaigns-suppression-sync.job.js";
import {
  ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME,
  ZOHO_CATALOGUE_INCREMENTAL_PATTERN,
  ZOHO_CATALOGUE_NIGHTLY_JOB_NAME,
  ZOHO_CATALOGUE_NIGHTLY_PATTERN,
  ZOHO_CATALOGUE_TIME_ZONE,
} from "../jobs/zoho-catalogue-sync.job.js";
import {
  ZOHO_LISTING_NIGHTLY_JOB_NAME,
  ZOHO_LISTING_NIGHTLY_MONITOR_KEY,
  ZOHO_LISTING_NIGHTLY_PATTERN,
  ZOHO_LISTING_NIGHTLY_TIME_ZONE,
  ZOHO_STATUS_NIGHTLY_JOB_NAME,
  ZOHO_STATUS_NIGHTLY_PATTERN,
} from "../jobs/zoho-listing-reconcile.job.js";
import {
  ZOHO_LOCATION_NIGHTLY_JOB_NAME,
  ZOHO_LOCATION_NIGHTLY_PATTERN,
  ZOHO_LOCATION_NIGHTLY_TIME_ZONE,
} from "../jobs/zoho-location-reconcile.job.js";
import { withSentryCronMonitor } from "../lib/sentry-cron.js";
import type { WorkerBootstrapDeps, WorkerErrorHandlerEntry } from "./types.js";
import { closeAll } from "./worker-utils.js";

export type WebhookWorkersHandle = {
  errorHandlers: WorkerErrorHandlerEntry[];
  close: () => Promise<void>;
};

export type RegisterWebhookWorkerInput = WorkerBootstrapDeps & {
  webhookProcessorDeps: ProcessInboundWebhookDeps;
  /** Set when the Zoho artwork sync is on; schedules its nightly check on this queue. */
  runZohoArtworkNightlyCheck?: () => Promise<void>;
  /** Set when the catalogue-master sync is on; schedules its 15-minute check on this queue. */
  runZohoCatalogueIncrementalCheck?: () => Promise<void>;
  /** Set when the catalogue-master sync is on; schedules its nightly pass on this queue. */
  runZohoCatalogueNightlyCheck?: () => Promise<void>;
  /** Set when the LAX listing on Zoho is on; schedules its nightly pass on this queue. */
  runZohoListingNightlyCheck?: () => Promise<void>;
  /** Set when the Zoho Status writeback is on and the listing is off; schedules the Status check. */
  runZohoStatusNightlyCheck?: () => Promise<void>;
  /** Set when the stock location on Zoho is on; schedules its nightly drift check. */
  runZohoLocationNightlyCheck?: () => Promise<void>;
  /** Finds artworks the register places in a Bid sale whose lot is not live; runs nightly. */
  runRegisterLotIntegrityCheck?: () => Promise<void>;
  /** Set when the Zoho Campaigns suppression sync is on; schedules its daily pass here. */
  runZohoCampaignsSuppressionSync?: () => Promise<void>;
};

export function registerWebhookWorker(input: RegisterWebhookWorkerInput): WebhookWorkersHandle {
  const {
    bullConnection,
    heartbeat,
    reportWorkerJobFailure,
    webhookProcessorDeps,
    runZohoArtworkNightlyCheck,
    runZohoCatalogueIncrementalCheck,
    runZohoCatalogueNightlyCheck,
    runZohoListingNightlyCheck,
    runZohoStatusNightlyCheck,
    runZohoLocationNightlyCheck,
    runRegisterLotIntegrityCheck,
    runZohoCampaignsSuppressionSync,
    sentryMonitorSlugs,
    queueOpts,
    log,
  } = input;

  const webhookQueue = new Queue<WebhookEventsJobData>(
    WEBHOOK_EVENTS_QUEUE_NAME,
    queueOpts(WEBHOOK_EVENTS_QUEUE_NAME),
  );

  const webhookWorker = new Worker<WebhookEventsJobData>(
    WEBHOOK_EVENTS_QUEUE_NAME,
    async (job) => {
      if (job.name === WEBHOOK_EVENT_DRAIN_JOB_NAME) {
        const count = await drainUnprocessedWebhookEvents(webhookProcessorDeps);
        log.info({ count }, "webhook_event drain completed");
        await heartbeat("webhook-events");
        return;
      }

      if (job.name === ZOHO_ARTWORK_NIGHTLY_JOB_NAME) {
        if (!runZohoArtworkNightlyCheck)
          throw new Error("zoho artwork nightly check not configured");
        await withSentryCronMonitor(
          ZOHO_ARTWORK_NIGHTLY_MONITOR_KEY,
          sentryMonitorSlugs,
          runZohoArtworkNightlyCheck,
        );
        await heartbeat("webhook-events");
        return;
      }

      if (job.name === ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME) {
        if (!runZohoCatalogueIncrementalCheck)
          throw new Error("zoho catalogue incremental check not configured");
        await withSentryCronMonitor(
          ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME,
          sentryMonitorSlugs,
          runZohoCatalogueIncrementalCheck,
        );
        await heartbeat("webhook-events");
        return;
      }

      if (job.name === ZOHO_CATALOGUE_NIGHTLY_JOB_NAME) {
        if (!runZohoCatalogueNightlyCheck)
          throw new Error("zoho catalogue nightly check not configured");
        await withSentryCronMonitor(
          ZOHO_CATALOGUE_NIGHTLY_JOB_NAME,
          sentryMonitorSlugs,
          runZohoCatalogueNightlyCheck,
        );
        await heartbeat("webhook-events");
        return;
      }

      if (job.name === ZOHO_CAMPAIGNS_SUPPRESSION_JOB_NAME) {
        if (!runZohoCampaignsSuppressionSync)
          throw new Error("zoho campaigns suppression sync not configured");
        await runZohoCampaignsSuppressionSync();
        await heartbeat("webhook-events");
        return;
      }

      if (job.name === ZOHO_LISTING_NIGHTLY_JOB_NAME) {
        if (!runZohoListingNightlyCheck)
          throw new Error("zoho listing nightly check not configured");
        await withSentryCronMonitor(
          ZOHO_LISTING_NIGHTLY_MONITOR_KEY,
          sentryMonitorSlugs,
          runZohoListingNightlyCheck,
        );
        await heartbeat("webhook-events");
        return;
      }

      if (job.name === ZOHO_STATUS_NIGHTLY_JOB_NAME) {
        if (!runZohoStatusNightlyCheck) throw new Error("zoho status nightly check not configured");
        await runZohoStatusNightlyCheck();
        await heartbeat("webhook-events");
        return;
      }

      if (job.name === ZOHO_LOCATION_NIGHTLY_JOB_NAME) {
        if (!runZohoLocationNightlyCheck)
          throw new Error("zoho location nightly check not configured");
        await runZohoLocationNightlyCheck();
        await heartbeat("webhook-events");
        return;
      }

      if (job.name === REGISTER_LOT_INTEGRITY_JOB_NAME) {
        if (!runRegisterLotIntegrityCheck)
          throw new Error("register lot integrity check not configured");
        await runRegisterLotIntegrityCheck();
        await heartbeat("webhook-events");
        return;
      }

      const eventKey = job.data?.eventKey;
      if (!eventKey || typeof eventKey !== "string") {
        throw new Error("webhook job missing eventKey");
      }

      await processInboundWebhookEvent(webhookProcessorDeps, eventKey);
      await heartbeat("webhook-events");
    },
    bullConnection,
  );
  webhookWorker.on("completed", () => void heartbeat("webhook-events"));
  webhookWorker.on("failed", (job, err) => {
    reportWorkerJobFailure(WEBHOOK_EVENTS_QUEUE_NAME, job, err);
  });

  void webhookQueue.add(
    WEBHOOK_EVENT_DRAIN_JOB_NAME,
    { eventKey: "drain" },
    {
      jobId: WEBHOOK_EVENT_DRAIN_JOB_NAME,
      repeat: { every: 60_000 },
      removeOnComplete: 100,
    },
  );

  if (runZohoArtworkNightlyCheck) {
    void webhookQueue.add(
      ZOHO_ARTWORK_NIGHTLY_JOB_NAME,
      { eventKey: ZOHO_ARTWORK_NIGHTLY_JOB_NAME },
      {
        jobId: ZOHO_ARTWORK_NIGHTLY_JOB_NAME,
        repeat: {
          pattern: ZOHO_ARTWORK_NIGHTLY_PATTERN,
          tz: ZOHO_ARTWORK_NIGHTLY_TIME_ZONE,
        },
        removeOnComplete: 30,
      },
    );
  }

  // A repeatable outlives the setting that created it, so both are cleared when the sync is off.
  const catalogueRepeats = [
    [
      ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME,
      ZOHO_CATALOGUE_INCREMENTAL_PATTERN,
      runZohoCatalogueIncrementalCheck,
    ],
    [ZOHO_CATALOGUE_NIGHTLY_JOB_NAME, ZOHO_CATALOGUE_NIGHTLY_PATTERN, runZohoCatalogueNightlyCheck],
  ] as const;
  for (const [name, pattern, run] of catalogueRepeats) {
    if (run) {
      void webhookQueue.add(
        name,
        { eventKey: name },
        {
          jobId: name,
          repeat: { pattern, tz: ZOHO_CATALOGUE_TIME_ZONE },
          removeOnComplete: 30,
        },
      );
    } else {
      void webhookQueue
        .removeRepeatable(name, { pattern, tz: ZOHO_CATALOGUE_TIME_ZONE, jobId: name })
        .catch((error: unknown) =>
          log.warn({ error, name }, "zoho catalogue repeatable not removed"),
        );
    }
  }

  if (runZohoCampaignsSuppressionSync) {
    void webhookQueue.add(
      ZOHO_CAMPAIGNS_SUPPRESSION_JOB_NAME,
      { eventKey: ZOHO_CAMPAIGNS_SUPPRESSION_JOB_NAME },
      {
        jobId: ZOHO_CAMPAIGNS_SUPPRESSION_JOB_NAME,
        repeat: {
          pattern: ZOHO_CAMPAIGNS_SUPPRESSION_PATTERN,
          tz: ZOHO_CAMPAIGNS_SUPPRESSION_TIME_ZONE,
        },
        removeOnComplete: 30,
      },
    );
  }

  if (runZohoListingNightlyCheck) {
    void webhookQueue.add(
      ZOHO_LISTING_NIGHTLY_JOB_NAME,
      { eventKey: ZOHO_LISTING_NIGHTLY_JOB_NAME },
      {
        jobId: ZOHO_LISTING_NIGHTLY_JOB_NAME,
        repeat: { pattern: ZOHO_LISTING_NIGHTLY_PATTERN, tz: ZOHO_LISTING_NIGHTLY_TIME_ZONE },
        removeOnComplete: 30,
      },
    );
  }

  if (!runZohoStatusNightlyCheck) {
    // A repeatable outlives the setting that created it, so clear it when the check is not configured.
    void webhookQueue
      .removeRepeatable(ZOHO_STATUS_NIGHTLY_JOB_NAME, {
        pattern: ZOHO_STATUS_NIGHTLY_PATTERN,
        tz: ZOHO_LISTING_NIGHTLY_TIME_ZONE,
        jobId: ZOHO_STATUS_NIGHTLY_JOB_NAME,
      })
      .catch((error: unknown) => log.warn({ error }, "zoho status nightly repeatable not removed"));
  } else {
    void webhookQueue.add(
      ZOHO_STATUS_NIGHTLY_JOB_NAME,
      { eventKey: ZOHO_STATUS_NIGHTLY_JOB_NAME },
      {
        jobId: ZOHO_STATUS_NIGHTLY_JOB_NAME,
        repeat: { pattern: ZOHO_STATUS_NIGHTLY_PATTERN, tz: ZOHO_LISTING_NIGHTLY_TIME_ZONE },
        removeOnComplete: 30,
      },
    );
  }

  if (!runZohoLocationNightlyCheck) {
    // A repeatable outlives the setting that created it, so clear it when the check is not configured.
    void webhookQueue
      .removeRepeatable(ZOHO_LOCATION_NIGHTLY_JOB_NAME, {
        pattern: ZOHO_LOCATION_NIGHTLY_PATTERN,
        tz: ZOHO_LOCATION_NIGHTLY_TIME_ZONE,
        jobId: ZOHO_LOCATION_NIGHTLY_JOB_NAME,
      })
      .catch((error: unknown) =>
        log.warn({ error }, "zoho location nightly repeatable not removed"),
      );
  } else {
    void webhookQueue.add(
      ZOHO_LOCATION_NIGHTLY_JOB_NAME,
      { eventKey: ZOHO_LOCATION_NIGHTLY_JOB_NAME },
      {
        jobId: ZOHO_LOCATION_NIGHTLY_JOB_NAME,
        repeat: { pattern: ZOHO_LOCATION_NIGHTLY_PATTERN, tz: ZOHO_LOCATION_NIGHTLY_TIME_ZONE },
        removeOnComplete: 30,
      },
    );
  }

  if (runRegisterLotIntegrityCheck) {
    void webhookQueue.add(
      REGISTER_LOT_INTEGRITY_JOB_NAME,
      { eventKey: REGISTER_LOT_INTEGRITY_JOB_NAME },
      {
        jobId: REGISTER_LOT_INTEGRITY_JOB_NAME,
        repeat: {
          pattern: REGISTER_LOT_INTEGRITY_PATTERN,
          tz: REGISTER_LOT_INTEGRITY_TIME_ZONE,
        },
        removeOnComplete: 30,
      },
    );
  }

  return {
    errorHandlers: [{ worker: webhookWorker, queue: WEBHOOK_EVENTS_QUEUE_NAME }],
    close: () => closeAll([webhookWorker, webhookQueue]),
  };
}
