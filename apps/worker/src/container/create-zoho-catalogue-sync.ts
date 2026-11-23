import type { createDb } from "@auction/db";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleZohoCatalogueSyncStore,
} from "@auction/persistence/repositories";
import type { Logger } from "pino";
import type { WorkerEnv } from "../env.js";
import {
  type CatalogueSyncModeSetting,
  ZohoCatalogueSyncService,
} from "../integrations/zoho/catalogue/catalogue-sync-service.js";
import { creditFloorOf } from "../integrations/zoho/catalogue/credit-floor.js";
import { createDrizzleDerivedCodeRegistryReader } from "../integrations/zoho/catalogue/drizzle-derived-code-registry.reader.js";
import { createDrizzlePrintRunLaxFactsReader } from "../integrations/zoho/catalogue/drizzle-print-run-lax-facts.reader.js";
import { CoqlZohoCatalogueMasterReader } from "../integrations/zoho/catalogue/zoho-catalogue-master-reader.js";
import {
  createZohoCoqlQuery,
  zohoCrmGatewayLimiter,
} from "../integrations/zoho/create-zoho-crm-gateway.js";
import type { ZohoScopeHealth } from "../integrations/zoho/zoho-scope-health.js";
import {
  type ZohoCatalogueSyncJobs,
  createZohoCatalogueSyncJobs,
} from "../jobs/zoho-catalogue-sync.job.js";

export type ZohoCatalogueSyncRuntime = {
  jobs: ZohoCatalogueSyncJobs;
  /** True when the passes and the retention purge should be scheduled (the mode is not off). */
  schedule: boolean;
};

/**
 * `ZOHO_PRINT_CATALOGUE_MODE` as the sync runs it: `live` is not available yet and runs as
 * `dry_run` (design PR 2: the live path is not reachable until the migration and flip).
 */
export function catalogueSyncModeFor(
  setting: WorkerEnv["ZOHO_PRINT_CATALOGUE_MODE"],
): CatalogueSyncModeSetting {
  return setting === "off" ? "off" : "dry_run";
}

/**
 * Builds the catalogue-master inbound sync. With the mode off the service still exists so a stored
 * print notice is consumed and ignored, but nothing is scheduled and Zoho is never called.
 */
export function createZohoCatalogueSyncRuntime(deps: {
  env: WorkerEnv;
  db: ReturnType<typeof createDb>;
  log: Logger;
  zohoScopeHealth?: ZohoScopeHealth;
}): ZohoCatalogueSyncRuntime {
  const { env, db, log, zohoScopeHealth } = deps;
  const mode = catalogueSyncModeFor(env.ZOHO_PRINT_CATALOGUE_MODE);
  if (env.ZOHO_PRINT_CATALOGUE_MODE === "live") {
    log.warn(
      { setting: "live", runsAs: "dry_run" },
      "ZOHO_PRINT_CATALOGUE_MODE=live is not available yet; the catalogue sync runs as a dry run",
    );
  }
  const store = new DrizzleZohoCatalogueSyncStore(db);
  const catalogueLog = log.child({ module: "zoho-catalogue-sync" });
  const service = new ZohoCatalogueSyncService({
    mode,
    allowlist: new Set(env.ZOHO_PRINT_CATALOGUE_ALLOWLIST),
    reader: new CoqlZohoCatalogueMasterReader(createZohoCoqlQuery(env)),
    register: new DrizzleArtworkRegisterRepository(db),
    shop: createDrizzlePrintRunLaxFactsReader(db),
    registry: createDrizzleDerivedCodeRegistryReader(db),
    report: store,
    watermark: store,
    ledger: store,
    creditsRemaining: () =>
      mode === "off" ? null : zohoCrmGatewayLimiter(env).getMetrics().apiCreditsRemaining,
    creditFloor: creditFloorOf(
      env.ZOHO_CRM_DAILY_CREDIT_ALLOWANCE,
      env.ZOHO_CATALOGUE_CREDIT_FLOOR_PERCENT,
    ),
    ...(zohoScopeHealth ? { scopes: zohoScopeHealth } : {}),
    log: catalogueLog,
  });
  return {
    jobs: createZohoCatalogueSyncJobs(service, { report: store, log: catalogueLog }),
    schedule: mode !== "off",
  };
}
