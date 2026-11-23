import type { ZohoCatalogueSyncService } from "../integrations/zoho/catalogue/catalogue-sync-service.js";

/**
 * The catalogue-master inbound sync's scheduled passes. They run on the inbound webhook queue, so
 * a failed pass lands on Failed jobs with the rest. Monitor keys are their job names.
 */
export const ZOHO_CATALOGUE_INCREMENTAL_JOB_NAME = "zoho-catalogue-incremental-check" as const;
/** Every 15 minutes: catches notices Zoho did not deliver (design 2.5). */
export const ZOHO_CATALOGUE_INCREMENTAL_PATTERN = "*/15 * * * *";

export const ZOHO_CATALOGUE_NIGHTLY_JOB_NAME = "zoho-catalogue-nightly-check" as const;
/** 02:30 London, as the artwork check: it exists on both clock-change nights. */
export const ZOHO_CATALOGUE_NIGHTLY_PATTERN = "30 2 * * *";
export const ZOHO_CATALOGUE_TIME_ZONE = "Europe/London";

/** The part of the sync the webhook worker and its scheduler call. */
export type ZohoCatalogueSyncJobs = {
  processPrintNotice: (input: { recordId: string; eventKey: string }) => Promise<void>;
  processOriginalNotice: (input: { productId: string; eventKey: string }) => Promise<void>;
  runIncrementalCheck: () => Promise<void>;
  runNightlyCheck: () => Promise<void>;
};

export function createZohoCatalogueSyncJobs(
  service: ZohoCatalogueSyncService,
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
  };
}
