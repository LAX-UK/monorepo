#!/usr/bin/env tsx
/**
 * The Zoho catalogue migration (design zoho-catalogue-master 4.2 to 4.4). `--dry-run` (the default)
 * reads LAX and Zoho, classifies every print run and records the report, writing nothing to Zoho
 * or LAX; `--apply` writes, and is refused unless the running worker reports its print group mirror
 * in the shadow and the report is settled, and while another apply or revert apply runs. See "Catalogue master: cut-over" in docs/integrations/zoho.md.
 */
import { writeFileSync } from "node:fs";
import { closeDb, createDb } from "@auction/db";
import { DrizzleZohoCatalogueMigrationStore } from "@auction/persistence/repositories";
import pino from "pino";
import { createCatalogueMigrationService } from "../container/create-zoho-catalogue-migration.js";
import { loadWorkerEnv } from "../env.js";
import { migrationReportCsv } from "../integrations/zoho/catalogue/migration/migration-csv.js";
import { assertZohoCrmOrgEnvironment } from "../integrations/zoho/zoho-crm-org-check.js";
import { parseCatalogueCutoverArgs } from "./zoho-catalogue-cutover.args.js";

async function main(): Promise<void> {
  const args = parseCatalogueCutoverArgs(process.argv.slice(2), "zoho:catalogue-master-migrate");
  const env = loadWorkerEnv();
  // The apply writes to Zoho, so it must reach the org it was meant for (sandbox first).
  if (args.apply)
    await assertZohoCrmOrgEnvironment({ ...env, ZOHO_FULFILMENT_MIRROR_MODE: "live" });
  const url = process.env.DATABASE_URL_WORKER ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL_WORKER or DATABASE_URL is required");
  const db = createDb(url);
  try {
    const service = createCatalogueMigrationService({ env, db, log: pino() });
    const summary = args.apply
      ? // Checks the running worker's print group mirror (its reported mode), never this shell's.
        await service.apply()
      : await service.dryRun();
    if (args.csv) {
      const outcomes = await new DrizzleZohoCatalogueMigrationStore(db).outcomesOf(summary.runId);
      writeFileSync(args.csv, migrationReportCsv(outcomes));
    }
    console.log(JSON.stringify(summary));
    if (summary.status !== "finished") process.exitCode = 1;
  } finally {
    await closeDb(db);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
