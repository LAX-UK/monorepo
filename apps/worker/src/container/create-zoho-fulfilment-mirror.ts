import type { createDb } from "@auction/db";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleZohoCatalogueRecordLock,
  zohoListingLockPool,
} from "@auction/persistence/repositories";
import type { Logger } from "pino";
import type { WorkerEnv } from "../env.js";
import type { CatalogueRecheckHook } from "../integrations/zoho/catalogue/catalogue-live-apply.js";
import { createDrizzlePrintRunLaxFactsReader } from "../integrations/zoho/catalogue/drizzle-print-run-lax-facts.reader.js";
import { CrmCatalogueMigrationZoho } from "../integrations/zoho/catalogue/migration/crm-catalogue-migration-zoho.js";
import { createDrizzleCatalogueMigrationLaxReader } from "../integrations/zoho/catalogue/migration/drizzle-migration-lax-reader.js";
import { createZohoCrmGatewayWithCoql } from "../integrations/zoho/create-zoho-crm-gateway.js";
import { createDrizzleOrderFulfilmentFactsReader } from "../integrations/zoho/fulfilment/drizzle-order-fulfilment-facts.reader.js";
import { createDrizzlePrintGroupFactsReader } from "../integrations/zoho/fulfilment/drizzle-print-group-facts.reader.js";
import { OrderMirror } from "../integrations/zoho/fulfilment/order-mirror.js";
import { OrderRunFacts } from "../integrations/zoho/fulfilment/order-run-facts.js";
import { PrintGroupMirror } from "../integrations/zoho/fulfilment/print-group-mirror.js";
import { ZohoFulfilmentMirror } from "../integrations/zoho/fulfilment/zoho-fulfilment-mirror.js";
import { CrmZohoOrderRecords } from "../integrations/zoho/fulfilment/zoho-order-modules.js";
import { CrmZohoPrintModules } from "../integrations/zoho/fulfilment/zoho-print-modules.js";

/**
 * The mode the print group half runs in: the fulfilment mirror's, unless the catalogue cut-over
 * has put it in shadow (`ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run` with the fulfilment mirror live),
 * where it writes nothing and skips with its own reason. `off` and `dry_run` stay as they are.
 */
export function printGroupMirrorMode<M extends WorkerEnv["ZOHO_FULFILMENT_MIRROR_MODE"]>(
  mode: M,
  groupSetting: WorkerEnv["ZOHO_PRINT_GROUP_MIRROR_MODE"],
): M | "shadow" {
  return mode === "live" && groupSetting === "dry_run" ? "shadow" : mode;
}

/**
 * Builds the fulfilment mirror to Zoho. With the mode off nothing is built, so neither Zoho nor
 * Shop's tables are ever touched. The environment schema makes the Zoho credentials required
 * otherwise, and `live` must pass the org check.
 */
export function createZohoFulfilmentMirror(deps: {
  env: WorkerEnv;
  db: ReturnType<typeof createDb>;
  log: Logger;
  /** The catalogue's LAX-side re-check hook, when its sync runs live. */
  catalogueRecheck?: CatalogueRecheckHook;
}): ZohoFulfilmentMirror | undefined {
  const { env, db, log } = deps;
  const mode = env.ZOHO_FULFILMENT_MIRROR_MODE;
  if (mode === "off") return undefined;
  const groupMode = printGroupMirrorMode(mode, env.ZOHO_PRINT_GROUP_MIRROR_MODE);
  if (groupMode !== mode) {
    log.info(
      { groups: groupMode, orders: mode },
      "print group mirror in shadow (ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run): it logs what it would write",
    );
  }
  const gateway = createZohoCrmGatewayWithCoql(env);
  const register = new DrizzleArtworkRegisterRepository(db);
  const fields = { collectorShare: env.ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS === "on" };
  const orderFacts = createDrizzleOrderFulfilmentFactsReader(db);
  const records = new CrmZohoOrderRecords(gateway);
  const catalogueMode = env.ZOHO_ORDER_MIRROR_CATALOGUE_MODE;
  // Off builds nothing: the order mirror reads and writes exactly what it did before PR 3c.
  const runFacts =
    catalogueMode === "off"
      ? undefined
      : new OrderRunFacts({
          lax: createDrizzleCatalogueMigrationLaxReader({
            db,
            register,
            sales: createDrizzlePrintRunLaxFactsReader(db),
            orders: orderFacts,
          }),
          zoho: new CrmCatalogueMigrationZoho(gateway),
          records,
          lock: new DrizzleZohoCatalogueRecordLock(zohoListingLockPool(db)),
          // A dry-run order mirror never writes, whatever the catalogue step's own setting.
          mode: mode === "live" && catalogueMode === "live" ? "live" : "dry_run",
          log: log.child({ module: "zoho-order-run-facts" }),
        });
  return new ZohoFulfilmentMirror({
    groups: new PrintGroupMirror({
      facts: createDrizzlePrintGroupFactsReader(db),
      register,
      zoho: new CrmZohoPrintModules(gateway, fields),
      mode: groupMode,
      fields,
      now: () => new Date(),
      log,
    }),
    orders: new OrderMirror({
      facts: orderFacts,
      register,
      zoho: records,
      fields: {
        orderRef: env.ZOHO_FULFILMENT_ORDER_REF_FIELD,
        framingSpec: env.ZOHO_FULFILMENT_FRAMING_SPEC_FIELD,
        dispatchPrints: env.ZOHO_FULFILMENT_DISPATCH_PRINTS_FIELD,
      },
      mode,
      collectorShare: fields.collectorShare,
      ...(runFacts ? { runFacts } : {}),
      log,
    }),
    ...(deps.catalogueRecheck ? { recheck: deps.catalogueRecheck } : {}),
  });
}
