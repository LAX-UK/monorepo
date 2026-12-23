#!/usr/bin/env tsx
/**
 * Fills LAX's artist and collection code registries from the stock codes already issued (design
 * zoho-catalogue-master 10.2, PR 3b). `--dry-run` (the default) reports what it would add and every
 * code it leaves out (legacy, non-conforming codes and clashes); `--apply` adds the entries, append
 * only (never renamed or removed). Run again, it adds nothing. Writes nothing to Zoho.
 */
import { writeFileSync } from "node:fs";
import { closeDb, createDb } from "@auction/db";
import { DrizzleCodeRegistryStore } from "@auction/persistence/repositories";
import {
  backfillCodeRegistry,
  registryProblemsCsv,
} from "../integrations/zoho/catalogue/code-registry-backfill.js";
import { readRegisterCodes } from "../integrations/zoho/catalogue/drizzle-derived-code-registry.reader.js";
import { parseCatalogueCutoverArgs } from "./zoho-catalogue-cutover.args.js";

async function main(): Promise<void> {
  const args = parseCatalogueCutoverArgs(process.argv.slice(2), "zoho:code-registry-backfill");
  const url = process.env.DATABASE_URL_WORKER ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL_WORKER or DATABASE_URL is required");
  const db = createDb(url);
  try {
    const summary = await backfillCodeRegistry({
      rows: () => readRegisterCodes(db),
      store: new DrizzleCodeRegistryStore(db),
      apply: args.apply,
    });
    if (args.csv) writeFileSync(args.csv, registryProblemsCsv(summary.problems));
    console.log(JSON.stringify(summary));
  } finally {
    await closeDb(db);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
