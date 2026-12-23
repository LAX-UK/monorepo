#!/usr/bin/env tsx
/**
 * Checks the cut-over's flag order on both apps before a step (design zoho-catalogue-master 4.3):
 * by default before step 7, `--before-step 9` before the canary and `--before-step 10` before the
 * allow-list is cleared. It reads what the running workers report and asks the running shop-api
 * which side masters the print catalogue; never this shell's environment. It writes nothing to LAX
 * or Zoho and never calls Zoho. Exit code 0 when the flags are in order, 1 otherwise.
 */
import {
  type PrintCatalogueMaster,
  createInventoryPeerClient,
} from "@auction/artwork-register-contracts";
import { closeDb, createDb } from "@auction/db";
import { DrizzleZohoCutoverWorkerModes } from "@auction/persistence/repositories";
import { readShopPrintCatalogueMaster } from "../container/create-zoho-catalogue-sync.js";
import { loadWorkerEnv } from "../env.js";
import { CUTOVER_WORKER_FRESH_MS } from "../integrations/zoho/catalogue/migration/cutover-guard.js";
import {
  cutoverPreflight,
  parseCutoverPreflightArgs,
} from "../integrations/zoho/catalogue/migration/cutover-preflight.js";

async function main(): Promise<void> {
  const args = parseCutoverPreflightArgs(process.argv.slice(2));
  const env = loadWorkerEnv();
  const url = process.env.DATABASE_URL_WORKER ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL_WORKER or DATABASE_URL is required");
  const baseUrl = env.SHOP_API_INVENTORY_BASE_URL;
  const clientId = env.INVENTORY_MACHINE_CLIENT_ID;
  const clientSecret = env.INVENTORY_MACHINE_CLIENT_SECRET;
  let printCatalogueMaster: PrintCatalogueMaster | null = null;
  if (baseUrl && clientId && clientSecret) {
    printCatalogueMaster = await readShopPrintCatalogueMaster(
      createInventoryPeerClient({ baseUrl, clientId, clientSecret }),
    );
  }
  const db = createDb(url);
  try {
    const now = new Date();
    const workers = await new DrizzleZohoCutoverWorkerModes(db).seenSince(
      new Date(now.getTime() - CUTOVER_WORKER_FRESH_MS),
    );
    const report = cutoverPreflight({
      beforeStep: args.beforeStep,
      workers,
      printCatalogueMaster,
      now,
    });
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
  } finally {
    await closeDb(db);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
