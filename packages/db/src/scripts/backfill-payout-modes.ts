/**
 * Classifies payouts that exist before the payout-mode schema and, with --apply, writes the parts
 * that are safe to write (see ../payout-modes-backfill.ts for every step). A dry run is the default:
 * it reads, writes nothing and prints what --apply would do and what it only reports.
 *
 * Usage from the repository root (the `--` before the flags is optional):
 *   DATABASE_URL=... pnpm --filter @auction/db db:backfill-payout-modes
 *   DATABASE_URL=... pnpm --filter @auction/db db:backfill-payout-modes -- --apply [--lock-timeout=5s]
 *
 * Every flag is validated before connecting. Before writing, --apply prints the target host and
 * database name (never the credentials). Run it with settlement and payout jobs switched off.
 */
import pg from "pg";
import { formatPayoutLines, formatPayoutModesReport } from "../payout-modes-backfill-format.js";
import { applyPayoutModesBackfill, reportPayoutModesBackfill } from "../payout-modes-backfill.js";
import { buildPgConnectionConfig } from "../ssl.js";
import { parsePayoutModesBackfillArgs } from "./backfill-payout-modes-args.js";

async function describeTarget(client: pg.Client): Promise<string> {
  const { rows } = await client.query<{ host: string | null; database: string }>(
    "SELECT host(inet_server_addr()) AS host, current_database() AS database",
  );
  const host = client.host || rows[0]?.host || "local socket";
  const port = client.port ? `:${client.port}` : "";
  return `host ${host}${port}, database ${rows[0]?.database ?? client.database}`;
}

async function main(): Promise<void> {
  const { apply, lockTimeoutMs } = parsePayoutModesBackfillArgs(process.argv.slice(2));
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL.");
  const client = new pg.Client(buildPgConnectionConfig(url));
  await client.connect();
  try {
    const target = await describeTarget(client);
    if (!apply) {
      console.log(`Dry run against ${target}: reading only, nothing written.`);
      for (const line of formatPayoutModesReport(await reportPayoutModesBackfill(client)))
        console.log(line);
      console.log("Dry run only. Re-run with --apply to write the changes listed above.");
      return;
    }
    console.log(`Applying the payout-mode backfill to ${target}.`);
    const result = await applyPayoutModesBackfill(client, { lockTimeoutMs });
    // The same per-payout lines a dry run prints, taken inside the transaction that wrote them.
    for (const line of formatPayoutLines(result.payouts)) console.log(line);
    console.log(
      `${result.legacyStripeDisbursementsAdded} legacy Stripe and ${result.legacyOutsideStripeDisbursementsAdded} legacy outside-Stripe money movements added; paid_method set on ${result.paidMethodsSet} payout(s).`,
    );
    console.log(
      `${result.combined.length} seller(s) had their open payouts combined; ${result.voided.length} Books bill(s) cancelled; ${result.payoutsBilledAtExit} open payout(s) will be billed when they stop taking lines; one-open-payout index ${result.openIndex.state === "exists" ? "exists" : "not created"}.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
