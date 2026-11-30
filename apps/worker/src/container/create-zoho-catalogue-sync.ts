import {
  type InventoryPeerClient,
  PRINT_CATALOGUE_APPLY_SUBROUTE,
  PRINT_CATALOGUE_MASTER_SUBROUTE,
  type PrintCatalogueMaster,
  createInventoryPeerClient,
  printCatalogueApplyAnswerSchema,
  printCatalogueMasterAnswerSchema,
} from "@auction/artwork-register-contracts";
import type { createDb } from "@auction/db";
import { lot } from "@auction/db/schema";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleCodeRegistryStore,
  DrizzleZohoCatalogueHoldStore,
  DrizzleZohoCatalogueRecordLock,
  DrizzleZohoCatalogueSyncStore,
  DrizzleZohoListingLock,
  zohoListingLockPool,
} from "@auction/persistence/repositories";
import { eq } from "drizzle-orm";
import type { Logger } from "pino";
import type { WorkerEnv } from "../env.js";
import {
  CatalogueLiveApply,
  type CatalogueRecheckHook,
  NO_RECHECK,
  type PrintCatalogueShop,
} from "../integrations/zoho/catalogue/catalogue-live-apply.js";
import {
  type CatalogueSyncModeSetting,
  ZohoCatalogueSyncService,
} from "../integrations/zoho/catalogue/catalogue-sync-service.js";
import { creditFloorOf } from "../integrations/zoho/catalogue/credit-floor.js";
import {
  createDrizzleDerivedCodeRegistryReader,
  createStoredOrDerivedCodeRegistryReader,
} from "../integrations/zoho/catalogue/drizzle-derived-code-registry.reader.js";
import { createDrizzlePrintRunLaxFactsReader } from "../integrations/zoho/catalogue/drizzle-print-run-lax-facts.reader.js";
import { CrmCatalogueMigrationZoho } from "../integrations/zoho/catalogue/migration/crm-catalogue-migration-zoho.js";
import { createDrizzleCatalogueMigrationLaxReader } from "../integrations/zoho/catalogue/migration/drizzle-migration-lax-reader.js";
import { CoqlZohoCatalogueMasterReader } from "../integrations/zoho/catalogue/zoho-catalogue-master-reader.js";
import {
  createZohoCoqlQuery,
  createZohoCrmGatewayWithCoql,
  zohoCrmGatewayLimiter,
} from "../integrations/zoho/create-zoho-crm-gateway.js";
import { createDrizzleOrderFulfilmentFactsReader } from "../integrations/zoho/fulfilment/drizzle-order-fulfilment-facts.reader.js";
import type { ZohoScopeHealth } from "../integrations/zoho/zoho-scope-health.js";
import {
  type ZohoCatalogueSyncJobs,
  createZohoCatalogueSyncJobs,
} from "../jobs/zoho-catalogue-sync.job.js";

/** The live half: LAX Shop over the inventory route, Zoho through the shared stack. */
function createLive(deps: {
  env: WorkerEnv;
  db: ReturnType<typeof createDb>;
  register: DrizzleArtworkRegisterRepository;
  holds: DrizzleZohoCatalogueHoldStore;
  shopFacts: ReturnType<typeof createDrizzlePrintRunLaxFactsReader>;
  log: Logger;
  recheck: CatalogueRecheckHook | undefined;
}): CatalogueLiveApply {
  const { env, db, register } = deps;
  const baseUrl = env.SHOP_API_INVENTORY_BASE_URL;
  const clientId = env.INVENTORY_MACHINE_CLIENT_ID;
  const clientSecret = env.INVENTORY_MACHINE_CLIENT_SECRET;
  if (!baseUrl || !clientId || !clientSecret)
    throw new Error("zoho_print_catalogue_live_not_configured");
  return new CatalogueLiveApply({
    zoho: new CrmCatalogueMigrationZoho(createZohoCrmGatewayWithCoql(env)),
    shop: createShopApiPrintCatalogue(
      createInventoryPeerClient({ baseUrl, clientId, clientSecret }),
    ),
    lax: createDrizzleCatalogueMigrationLaxReader({
      db,
      register,
      sales: deps.shopFacts,
      orders: createDrizzleOrderFulfilmentFactsReader(db),
    }),
    listings: deps.shopFacts,
    register,
    holds: deps.holds,
    productLock: new DrizzleZohoListingLock(zohoListingLockPool(db)),
    recheck: deps.recheck ?? NO_RECHECK,
    log: deps.log,
  });
}

/** Whether any LAX Bid lot (in any state, deleted or not) was ever made for a register record. */
export function lotCreatedReader(db: ReturnType<typeof createDb>) {
  return async (registerId: string): Promise<boolean> => {
    const rows = await db
      .select({ id: lot.id })
      .from(lot)
      .where(eq(lot.artworkRegisterId, registerId))
      .limit(1);
    return rows.length > 0;
  };
}

export type ZohoCatalogueSyncRuntime = {
  jobs: ZohoCatalogueSyncJobs;
  /** True when the passes and the retention purge should be scheduled (the mode is not off). */
  schedule: boolean;
};

/** `ZOHO_PRINT_CATALOGUE_MODE` as the sync runs it (live since the flip, PR 3b). */
export function catalogueSyncModeFor(
  setting: WorkerEnv["ZOHO_PRINT_CATALOGUE_MODE"],
): CatalogueSyncModeSetting {
  return setting;
}

/** LAX Shop's apply over the inventory machine route; a briefly unreachable Shop is retried. */
export function createShopApiPrintCatalogue(peer: InventoryPeerClient): PrintCatalogueShop {
  return {
    apply: (request) =>
      peer.call("POST", PRINT_CATALOGUE_APPLY_SUBROUTE, printCatalogueApplyAnswerSchema, request),
  };
}

/**
 * shop-api's running `PRINT_CATALOGUE_MASTER` over the inventory machine route, for the cut-over
 * preflight; null when shop-api cannot be reached or does not answer it.
 */
export async function readShopPrintCatalogueMaster(
  peer: InventoryPeerClient,
): Promise<PrintCatalogueMaster | null> {
  try {
    const answer = await peer.call(
      "GET",
      PRINT_CATALOGUE_MASTER_SUBROUTE,
      printCatalogueMasterAnswerSchema,
    );
    return answer.printCatalogueMaster;
  } catch {
    return null;
  }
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
  /** The LAX-side re-check hook (live only). */
  recheck?: CatalogueRecheckHook;
}): ZohoCatalogueSyncRuntime {
  const { env, db, log, zohoScopeHealth } = deps;
  const mode = catalogueSyncModeFor(env.ZOHO_PRINT_CATALOGUE_MODE);
  const store = new DrizzleZohoCatalogueSyncStore(db);
  const catalogueLog = log.child({ module: "zoho-catalogue-sync" });
  const register = new DrizzleArtworkRegisterRepository(db);
  const holds = new DrizzleZohoCatalogueHoldStore(db);
  const shopFacts = createDrizzlePrintRunLaxFactsReader(db);
  const live =
    mode === "live"
      ? createLive({
          env,
          db,
          register,
          holds,
          shopFacts,
          log: catalogueLog,
          recheck: deps.recheck,
        })
      : null;
  const service = new ZohoCatalogueSyncService({
    mode,
    allowlist: new Set(env.ZOHO_PRINT_CATALOGUE_ALLOWLIST),
    reader: new CoqlZohoCatalogueMasterReader(createZohoCoqlQuery(env), Date.now, {
      bidItems: env.ZOHO_BID_ITEMS_MODE !== "off",
    }),
    register,
    shop: shopFacts,
    registry: createStoredOrDerivedCodeRegistryReader(
      new DrizzleCodeRegistryStore(db),
      createDrizzleDerivedCodeRegistryReader(db),
    ),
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
    ...(live
      ? { live, lock: new DrizzleZohoCatalogueRecordLock(zohoListingLockPool(db)), holds }
      : {}),
    bidItems: {
      mode: env.ZOHO_BID_ITEMS_MODE,
      lotCreatedFor: lotCreatedReader(db),
    },
  });
  return {
    jobs: createZohoCatalogueSyncJobs(service, { report: store, log: catalogueLog }),
    schedule: mode !== "off",
  };
}
