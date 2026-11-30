#!/usr/bin/env node
/**
 * Normalise production's migration ledger from the release lineage before main's first
 * production migrate. Dry run by default; `--apply` writes.
 *
 *   DATABASE_URL_OWNER=... pnpm db:normalise-release-lineage --release-head=<sha>
 *   DATABASE_URL_OWNER=... pnpm db:normalise-release-lineage --release-head=<sha> --apply
 *
 * `--release-head` is the release commit production runs; it must be the approved head in
 * `release-lineage-mapping.ts`. See docs/engineering/release-main-parity.md.
 */
import pg from "pg";
import { readJournalMigrations } from "../migrate-runner.js";
import { PgReleaseLineageUnitOfWork } from "../release-lineage-archive.js";
import { RELEASE_LINEAGE_BASELINE } from "../release-lineage-mapping.js";
import type { CorrectionToApply } from "../release-lineage-normalisation.js";
import {
  type NormalisationReport,
  normaliseReleaseLineage,
} from "../release-lineage-normaliser.js";
import { buildPgConnectionConfig } from "../ssl.js";

function readReleaseHead(argv: readonly string[]): string {
  const flag = argv.find((arg) => arg.startsWith("--release-head="));
  const value = flag?.slice("--release-head=".length).trim();
  if (!value) {
    throw new Error("--release-head=<sha> is required: the release commit production runs");
  }
  return value;
}

function describeCorrection({ ledgerId, correction }: CorrectionToApply): string {
  switch (correction.kind) {
    case "restamp":
      return `restamp ${correction.tag} (ledger id ${ledgerId}): ${correction.productionWhen} -> ${correction.mainWhen}`;
    case "rehash":
      return `rehash ${correction.tag} (ledger id ${ledgerId}) at ${correction.when}: ${correction.productionHash} -> ${correction.mainHash}`;
    case "record":
      return `record ${correction.tag} at ${correction.when} (${correction.hash}); its ${correction.requiredObjects.length} objects exist`;
  }
}

function formatReport(report: NormalisationReport): string[] {
  const lines = [`Release head ${report.releaseHead} (approved).`];
  if (report.plan.status === "already-normalised") {
    lines.push(
      `Already normalised: the corrections table and the archive hold the approved rows, and the ledger equals main's journal through ${RELEASE_LINEAGE_BASELINE.tag} plus ${report.plan.mainRowsAboveBaseline} main rows after it. Nothing to do.`,
    );
    return lines;
  }
  const { corrections, rows } = report.plan;
  lines.push(
    `${report.wrote ? "Corrected" : "Will correct"} ${corrections.length} ledger rows where production's differs from main's journal:`,
  );
  for (const item of corrections) lines.push(`  ${describeCorrection(item)}`);
  lines.push(
    `${report.wrote ? "Archived" : "Will archive"} ${rows.length} release rows; the ledger then ends at ${RELEASE_LINEAGE_BASELINE.tag}:`,
  );
  for (const { ledgerId, row } of rows) {
    const next =
      row.disposition.kind === "adopt"
        ? `main ${row.disposition.mainTag} is recorded without executing`
        : "archive only";
    lines.push(
      `  ${row.releaseWhen} ${row.releaseTag} ${row.sha256} (ledger id ${ledgerId}): ${next}`,
    );
  }
  if (!report.wrote) {
    lines.push(
      "Dry run: nothing was written. Re-run with --apply to correct and archive these rows.",
    );
  }
  return lines;
}

async function main() {
  const releaseHead = readReleaseHead(process.argv);
  const mode = process.argv.includes("--apply") ? "apply" : "dry-run";
  const url = process.env.DATABASE_URL_OWNER;
  if (!url) throw new Error("DATABASE_URL_OWNER is required");

  const client = new pg.Client(buildPgConnectionConfig(url));
  await client.connect();
  try {
    const report = await normaliseReleaseLineage({
      unitOfWork: new PgReleaseLineageUnitOfWork(client),
      journal: readJournalMigrations(),
      releaseHead,
      mode,
    });
    for (const line of formatReport(report)) console.log(line);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
