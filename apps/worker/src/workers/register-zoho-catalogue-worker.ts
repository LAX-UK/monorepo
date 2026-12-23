import { ZOHO_CATALOGUE_SYNC_QUEUE_NAME } from "@auction/queues";
import { Queue, Worker } from "bullmq";
import {
  type CatalogueRecheckJobData,
  ZOHO_CATALOGUE_RECHECK_JOB_NAME,
  recheckJobData,
} from "../integrations/zoho/catalogue/catalogue-recheck-queue.js";
import {
  ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME,
  ZOHO_CATALOGUE_INCREMENTAL_PATTERN,
  ZOHO_CATALOGUE_NIGHTLY_JOB_NAME,
  ZOHO_CATALOGUE_NIGHTLY_PATTERN,
  ZOHO_CATALOGUE_RETENTION_JOB_NAME,
  ZOHO_CATALOGUE_RETENTION_PATTERN,
  ZOHO_CATALOGUE_TIME_ZONE,
} from "../jobs/zoho-catalogue-sync.job.js";
import { withSentryCronMonitor } from "../lib/sentry-cron.js";
import type { WorkerBootstrapDeps, WorkerErrorHandlerEntry } from "./types.js";
import { closeAll } from "./worker-utils.js";

export type ZohoCatalogueWorkerHandle = {
  errorHandlers: WorkerErrorHandlerEntry[];
  close: () => Promise<void>;
};

export type ZohoCatalogueScheduledJobs = {
  runIncrementalCheck: () => Promise<void>;
  runNightlyCheck: () => Promise<void>;
  runRetentionPurge: () => Promise<void>;
  runRecheck: (input: CatalogueRecheckJobData) => Promise<void>;
};

const SCHEDULE = [
  [ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME, ZOHO_CATALOGUE_INCREMENTAL_PATTERN],
  [ZOHO_CATALOGUE_NIGHTLY_JOB_NAME, ZOHO_CATALOGUE_NIGHTLY_PATTERN],
  [ZOHO_CATALOGUE_RETENTION_JOB_NAME, ZOHO_CATALOGUE_RETENTION_PATTERN],
] as const;

/**
 * The catalogue sync's scheduled passes and its retention purge, on their own queue with
 * concurrency 1: a long nightly pass never delays inbound webhooks (Stripe, Postmark, Xero,
 * Zoho notices), and the passes never overlap each other. A failed run is not retried: the next
 * check reads from the watermark and makes up for it. With the mode off nothing is scheduled and
 * any repeatable left from before is removed.
 */
export function registerZohoCatalogueWorker(
  deps: WorkerBootstrapDeps,
  jobs: ZohoCatalogueScheduledJobs | null,
): ZohoCatalogueWorkerHandle {
  const { log, bullConnection, sentryMonitorSlugs, reportWorkerJobFailure } = deps;
  const queue = new Queue(ZOHO_CATALOGUE_SYNC_QUEUE_NAME, bullConnection);

  if (!jobs) {
    // A repeatable outlives the setting that created it, so it is cleared when the sync is off.
    for (const [name, pattern] of SCHEDULE) {
      void queue
        .removeRepeatable(name, { pattern, tz: ZOHO_CATALOGUE_TIME_ZONE, jobId: name })
        .catch((error: unknown) =>
          log.warn({ error, name }, "zoho catalogue repeatable not removed"),
        );
    }
    return { errorHandlers: [], close: () => closeAll([queue]) };
  }

  const runs: Record<(typeof SCHEDULE)[number][0], () => Promise<void>> = {
    [ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME]: jobs.runIncrementalCheck,
    [ZOHO_CATALOGUE_NIGHTLY_JOB_NAME]: jobs.runNightlyCheck,
    [ZOHO_CATALOGUE_RETENTION_JOB_NAME]: jobs.runRetentionPurge,
  };
  const worker = new Worker(
    ZOHO_CATALOGUE_SYNC_QUEUE_NAME,
    async (job) => {
      if (job.name === ZOHO_CATALOGUE_RECHECK_JOB_NAME) {
        const input = recheckJobData(job.data);
        if (!input) throw new Error("zoho catalogue re-check without its data");
        await jobs.runRecheck(input);
        return;
      }
      const run = Object.hasOwn(runs, job.name) ? runs[job.name as keyof typeof runs] : undefined;
      if (!run) throw new Error(`unknown zoho catalogue job ${job.name}`);
      await withSentryCronMonitor(job.name, sentryMonitorSlugs, run);
    },
    { ...bullConnection, concurrency: 1 },
  );
  worker.on("failed", (job, err) => {
    reportWorkerJobFailure(ZOHO_CATALOGUE_SYNC_QUEUE_NAME, job, err);
  });
  for (const [name, pattern] of SCHEDULE) {
    void queue.add(
      name,
      {},
      {
        jobId: name,
        repeat: { pattern, tz: ZOHO_CATALOGUE_TIME_ZONE },
        removeOnComplete: 50,
        removeOnFail: 100,
      },
    );
  }
  log.info("zoho catalogue sync repeats registered (15-minute check, nightly pass, retention)");
  return {
    errorHandlers: [{ worker, queue: ZOHO_CATALOGUE_SYNC_QUEUE_NAME }],
    close: () => closeAll([worker, queue]),
  };
}
