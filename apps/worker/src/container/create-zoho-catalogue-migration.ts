import { createInventoryPeerClient } from "@auction/artwork-register-contracts";
import type { createDb } from "@auction/db";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleDomainEventDeliveryRepository,
  DrizzleZohoCatalogueHoldStore,
  DrizzleZohoCatalogueMigrationStore,
  DrizzleZohoCatalogueSyncStore,
  DrizzleZohoCutoverLock,
  DrizzleZohoCutoverWorkerModes,
  zohoListingLockPool,
} from "@auction/persistence/repositories";
import type { Logger } from "pino";
import type { WorkerEnv } from "../env.js";
import { createDrizzlePrintRunLaxFactsReader } from "../integrations/zoho/catalogue/drizzle-print-run-lax-facts.reader.js";
import {
  CatalogueCopyBackService,
  copyBackPending,
} from "../integrations/zoho/catalogue/migration/catalogue-copy-back-service.js";
import { CatalogueMigrationService } from "../integrations/zoho/catalogue/migration/catalogue-migration-service.js";
import { CatalogueRevertService } from "../integrations/zoho/catalogue/migration/catalogue-revert-service.js";
import { CrmCatalogueMigrationZoho } from "../integrations/zoho/catalogue/migration/crm-catalogue-migration-zoho.js";
import { cutoverGuard } from "../integrations/zoho/catalogue/migration/cutover-guard.js";
import { createDrizzleCatalogueMigrationLaxReader } from "../integrations/zoho/catalogue/migration/drizzle-migration-lax-reader.js";
import { createZohoCrmGatewayWithCoql } from "../integrations/zoho/create-zoho-crm-gateway.js";
import { createDrizzleOrderFulfilmentFactsReader } from "../integrations/zoho/fulfilment/drizzle-order-fulfilment-facts.reader.js";
import { createDrizzlePrintGroupFactsReader } from "../integrations/zoho/fulfilment/drizzle-print-group-facts.reader.js";
import { PrintGroupMirror } from "../integrations/zoho/fulfilment/print-group-mirror.js";
import { CrmZohoPrintModules } from "../integrations/zoho/fulfilment/zoho-print-modules.js";
import { createShopApiPrintCatalogue } from "./create-zoho-catalogue-sync.js";

type Db = ReturnType<typeof createDb>;

/**
 * What the cut-over's writes check, from the running system (design 4.3): the lock that lets one
 * apply or revert apply run at a time, and the modes the running workers report. Never the
 * environment of the shell the script runs in.
 */
function cutoverControls(db: Db) {
  return {
    lock: new DrizzleZohoCutoverLock(zohoListingLockPool(db)),
    guard: cutoverGuard(new DrizzleZohoCutoverWorkerModes(db), () => new Date()),
  };
}

function laxReader(db: Db, register: DrizzleArtworkRegisterRepository) {
  return createDrizzleCatalogueMigrationLaxReader({
    db,
    register,
    sales: createDrizzlePrintRunLaxFactsReader(db),
    orders: createDrizzleOrderFulfilmentFactsReader(db),
  });
}

/** The catalogue migration (`zoho:catalogue-master-migrate`), wired to Zoho and LAX. */
export function createCatalogueMigrationService(deps: {
  env: WorkerEnv;
  db: Db;
  log: Logger;
}): CatalogueMigrationService {
  const { env, db, log } = deps;
  const register = new DrizzleArtworkRegisterRepository(db);
  return new CatalogueMigrationService({
    lax: laxReader(db, register),
    zoho: new CrmCatalogueMigrationZoho(createZohoCrmGatewayWithCoql(env)),
    register,
    report: new DrizzleZohoCatalogueMigrationStore(db),
    deliveries: new DrizzleDomainEventDeliveryRepository(db),
    ...cutoverControls(db),
    log: log.child({ module: "zoho-catalogue-migration" }),
  });
}

/**
 * The revert (`zoho:catalogue-master-revert`): its re-mirror is the print group mirror run live
 * (dry run for `--dry-run`, which only previews), with the worker's collector-share field setting.
 */
export function createCatalogueRevertService(deps: {
  env: WorkerEnv;
  db: Db;
  log: Logger;
  apply: boolean;
}): CatalogueRevertService {
  const { env, db, log, apply } = deps;
  const gateway = createZohoCrmGatewayWithCoql(env);
  const register = new DrizzleArtworkRegisterRepository(db);
  const fields = { collectorShare: env.ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS === "on" };
  const revertLog = log.child({ module: "zoho-catalogue-revert" });
  return new CatalogueRevertService({
    report: new DrizzleZohoCatalogueMigrationStore(db),
    ...cutoverControls(db),
    zoho: new CrmCatalogueMigrationZoho(gateway),
    lax: laxReader(db, register),
    groups: new PrintGroupMirror({
      facts: createDrizzlePrintGroupFactsReader(db),
      register,
      zoho: new CrmZohoPrintModules(gateway, fields),
      mode: apply ? "live" : "dry_run",
      fields,
      now: () => new Date(),
      log: revertLog,
    }),
    log: revertLog,
    flipPending: async () => {
      const report = new DrizzleZohoCatalogueMigrationStore(db);
      const last = await report.latestRun("copy_back_apply", { ran: true });
      return copyBackPending({
        lastLiveAt: await new DrizzleZohoCatalogueSyncStore(db).lastLiveActivityAt(),
        lastCopyBack: last ? { status: last.status, finishedAt: last.finishedAt } : null,
      });
    },
  });
}

/**
 * The revert after the flip, first half (`zoho:catalogue-master-revert --copy-back`): Zoho's print
 * fields copied into LAX Shop over the inventory route (`--dry-run` answers and rolls back).
 */
export function createCatalogueCopyBackService(deps: {
  env: WorkerEnv;
  db: Db;
  log: Logger;
}): CatalogueCopyBackService {
  const { env, db, log } = deps;
  const baseUrl = env.SHOP_API_INVENTORY_BASE_URL;
  const clientId = env.INVENTORY_MACHINE_CLIENT_ID;
  const clientSecret = env.INVENTORY_MACHINE_CLIENT_SECRET;
  if (!baseUrl || !clientId || !clientSecret) {
    throw new Error(
      "SHOP_API_INVENTORY_BASE_URL, INVENTORY_MACHINE_CLIENT_ID and INVENTORY_MACHINE_CLIENT_SECRET are required for the copy-back",
    );
  }
  return new CatalogueCopyBackService({
    zoho: new CrmCatalogueMigrationZoho(createZohoCrmGatewayWithCoql(env)),
    listings: createDrizzlePrintRunLaxFactsReader(db),
    register: new DrizzleArtworkRegisterRepository(db),
    shop: createShopApiPrintCatalogue(
      createInventoryPeerClient({ baseUrl, clientId, clientSecret }),
    ),
    holds: new DrizzleZohoCatalogueHoldStore(db),
    report: new DrizzleZohoCatalogueMigrationStore(db),
    ...cutoverControls(db),
    log: log.child({ module: "zoho-catalogue-copy-back" }),
  });
}
