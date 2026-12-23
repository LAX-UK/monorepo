#!/usr/bin/env tsx
/**
 * Rolls the Zoho catalogue cut-over back before the flip (design zoho-catalogue-master 4.3,
 * "between step 5 and step 9"): puts back what the open conversion blanked, re-mirrors every main
 * run from LAX and checks Zoho against its pre-apply values. `--dry-run` (the default) lists it
 * all, including Zoho edits made since the apply, and writes nothing; `--apply` is refused unless
 * the running worker reports its group mirror live again and its inbound print sync not live, and
 * while another apply or revert apply runs.
 *
 * After the flip (4.3, "after step 9"), `--copy-back [--dry-run | --apply]` first copies Zoho's
 * print fields into LAX Shop's listings (edits made in Zoho since the flip are kept), while the
 * group mirror is still shadowed; the revert's `--apply` is refused until it has run.
 */
import { writeFileSync } from "node:fs";
import { closeDb, createDb } from "@auction/db";
import { DrizzleZohoCatalogueMigrationStore } from "@auction/persistence/repositories";
import pino from "pino";
import {
  createCatalogueCopyBackService,
  createCatalogueRevertService,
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
    let summary: { runId: string; status: string };
    if (args.copyBack) {
      // After the flip: Zoho's edits into LAX first, while the group mirror is still shadowed.
      const copyBack = createCatalogueCopyBackService({ env, db, log: pino() });
      summary = args.apply ? await copyBack.apply() : await copyBack.dryRun();
    } else {
      const service = createCatalogueRevertService({ env, db, log: pino(), apply: args.apply });
      summary = args.apply
        ? // Checks the running worker's modes (as it reports them), never this shell's.
          await service.apply()
        : await service.dryRun();
    }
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
