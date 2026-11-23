#!/usr/bin/env tsx
/**
 * Rolls the Zoho catalogue cut-over back before the flip (design zoho-catalogue-master 4.3,
 * "between step 5 and step 9"): puts back what the open conversion blanked, re-mirrors every main
 * run from LAX and checks Zoho against its pre-apply values. `--dry-run` (the default) lists it
 * all, including Zoho edits made since the apply, and writes nothing; `--apply` is refused unless
 * the worker runs the group mirror live again and the inbound print sync is not live.
 */
import { writeFileSync } from "node:fs";
import { closeDb, createDb } from "@auction/db";
import { DrizzleZohoCatalogueMigrationStore } from "@auction/persistence/repositories";
import pino from "pino";
import {
  createCatalogueRevertService,
  groupMirrorWritesToZoho,
} from "../container/create-zoho-catalogue-migration.js";
import { loadWorkerEnv } from "../env.js";
import { migrationReportCsv } from "../integrations/zoho/catalogue/migration/migration-csv.js";
import { assertZohoCrmOrgEnvironment } from "../integrations/zoho/zoho-crm-org-check.js";
import { parseCatalogueCutoverArgs } from "./zoho-catalogue-cutover.args.js";

async function main(): Promise<void> {
  const args = parseCatalogueCutoverArgs(process.argv.slice(2), "zoho:catalogue-master-revert");
  const env = loadWorkerEnv();
  if (args.apply)
    await assertZohoCrmOrgEnvironment({ ...env, ZOHO_FULFILMENT_MIRROR_MODE: "live" });
  const url = process.env.DATABASE_URL_WORKER ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL_WORKER or DATABASE_URL is required");
  const db = createDb(url);
  try {
    const service = createCatalogueRevertService({ env, db, log: pino(), apply: args.apply });
    const summary = args.apply
      ? await service.apply({
          groupMirrorLive: groupMirrorWritesToZoho(env),
          catalogueLive: env.ZOHO_PRINT_CATALOGUE_MODE === "live",
        })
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
