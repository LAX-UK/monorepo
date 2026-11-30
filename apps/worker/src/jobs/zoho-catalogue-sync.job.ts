import type { IZohoCatalogueSyncReport } from "@auction/persistence/interfaces";
import type { CatalogueRecheckJobData } from "../integrations/zoho/catalogue/catalogue-recheck-queue.js";
import type { ZohoCatalogueSyncService } from "../integrations/zoho/catalogue/catalogue-sync-service.js";

/**
 * The catalogue-master inbound sync's scheduled passes and its retention purge. They run on their
 * own queue (`ZOHO_CATALOGUE_SYNC_QUEUE_NAME`), so a long pass never delays inbound webhooks. A
 * failed run lands on Failed jobs. Monitor keys are their job names.
 */
export const ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME = "zoho-catalogue-incremental-check" as const;
/** Every 15 minutes: catches notices Zoho did not deliver (design 2.5). */
export const ZOHO_CATALOGUE_INCREMENTAL_PATTERN = "*/15 * * * *";

export const ZOHO_CATALOGUE_NIGHTLY_JOB_NAME = "zoho-catalogue-nightly-check" as const;
/** 02:30 London, as the artwork check: it exists on both clock-change nights. */
export const ZOHO_CATALOGUE_NIGHTLY_PATTERN = "30 2 * * *";
export const ZOHO_CATALOGUE_TIME_ZONE = "Europe/London";

export const ZOHO_CATALOGUE_RETENTION_JOB_NAME = "zoho-catalogue-retention" as const;
/** 04:15 London: after the nightly pass, before the working day. */
export const ZOHO_CATALOGUE_RETENTION_PATTERN = "15 4 * * *";

/** Results (passes and notices) are kept 30 days: Last check and the alerts read recent ones. */
export const ZOHO_CATALOGUE_OUTCOME_RETENTION_DAYS = 30;
/** Pass rows (one per pass, small) are kept 90 days for the run history. */
export const ZOHO_CATALOGUE_RUN_RETENTION_DAYS = 90;
const RETENTION_BATCH_SIZE = 5_000;
/** Bounds one run (500,000 rows); the next day's run takes up what is left. */
const RETENTION_MAX_BATCHES = 100;
const DAY_MS = 86_400_000;

/** The part of the sync the workers and their scheduler call. */
export type ZohoCatalogueSyncJobs = {
  processPrintNotice: (input: { recordId: string; eventKey: string }) => Promise<void>;
  processOriginalNotice: (input: { productId: string; eventKey: string }) => Promise<void>;
  runIncrementalCheck: () => Promise<void>;
  runNightlyCheck: () => Promise<void>;
  runRetentionPurge: () => Promise<void>;
  /** A LAX-side change asked for the holds waiting for it to be checked again (3.3). */
  runRecheck: (input: CatalogueRecheckJobData) => Promise<void>;
  /** Sets the gauges a restart would reset from what the store already knows. */
  seedGauges: () => Promise<void>;
};

type Logger = { info: (obj: unknown, msg?: string) => void };

/**
 * Deletes the sync's results and passes past retention, keeping the newest pass of each kind with
 * its results. The ledger of records (one row per Zoho record) and the watermarks are never
 * purged: they are bounded by the catalogue's size. Running it again changes nothing.
 */
export async function purgeZohoCatalogueSyncResults(input: {
  report: Pick<IZohoCatalogueSyncReport, "purgeExpired">;
  log: Logger;
  now?: Date;
}): Promise<{ outcomes: number; runs: number }> {
  const now = input.now ?? new Date();
  const purged = await input.report.purgeExpired({
    outcomesBefore: new Date(now.getTime() - ZOHO_CATALOGUE_OUTCOME_RETENTION_DAYS * DAY_MS),
    runsBefore: new Date(now.getTime() - ZOHO_CATALOGUE_RUN_RETENTION_DAYS * DAY_MS),
    batchSize: RETENTION_BATCH_SIZE,
    maxBatches: RETENTION_MAX_BATCHES,
  });
  input.log.info(purged, "zoho catalogue sync results purged past retention");
  return purged;
}

export function createZohoCatalogueSyncJobs(
  service: ZohoCatalogueSyncService,
  retention: { report: Pick<IZohoCatalogueSyncReport, "purgeExpired">; log: Logger },
): ZohoCatalogueSyncJobs {
  return {
    processPrintNotice: (input) => service.processPrintNotice(input),
    processOriginalNotice: (input) => service.processOriginalNotice(input),
    runIncrementalCheck: async () => {
      await service.runIncremental();
    },
    runNightlyCheck: async () => {
      await service.runNightly();
    },
    runRetentionPurge: async () => {
      await purgeZohoCatalogueSyncResults(retention);
    },
    runRecheck: async (input) => {
      await service.recheckWaiting(input);
    },
    seedGauges: () => service.seedGauges(),
  };
}
