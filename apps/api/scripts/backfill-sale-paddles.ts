/**
 * Gives existing bidders in scheduled and active sales the paddles they are missing, so the public
 * bid history shows their paddle endings. Approved registrations go first (by decision time), then
 * bidders with commitments who need no registration (by first commitment). Closed sales and sales
 * run on ATG are left alone.
 *
 * Dry run (default), prints what would be given and writes nothing:
 *   DATABASE_URL=<api role address> pnpm --filter @auction/api backfill:sale-paddles
 *   ... -- --sale <sale id>        one sale only
 * Apply:
 *   DATABASE_URL=<api role address> pnpm --filter @auction/api backfill:sale-paddles -- --apply
 *
 * Run it with the Bid API's database role, never the worker's (which has no access to the paddle
 * ledger). Safe to run again, and safe while a sale is live. See docs/runbooks/sale-paddle-backfill.md.
 */
import { createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import { createSalePaddleBackfill } from "../src/container/create-sale-paddle-backfill.js";
import type { PaddleBackfillGroupReport } from "../src/services/sale-paddle-backfill.service.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL to the Bid API's database address.");
  process.exit(1);
}

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const saleFlag = args.indexOf("--sale");
const saleId = saleFlag >= 0 ? args[saleFlag + 1] : undefined;
if (saleFlag >= 0 && !saleId) {
  console.error("--sale needs a sale id.");
  process.exit(1);
}

const db = createDb(url);
const whoResult = await db.execute(sql`select current_user as role`);
const role = (whoResult as unknown as { rows?: { role: string }[] }).rows?.[0]?.role ?? "unknown";
if (role === "worker_app") {
  console.error("Run this with the Bid API's database role: the worker role has no paddle grants.");
  process.exit(1);
}

const log = {
  info: (fields: Record<string, unknown>, message: string) =>
    console.log(JSON.stringify({ level: "info", message, ...fields })),
  warn: (fields: Record<string, unknown>, message: string) =>
    console.warn(JSON.stringify({ level: "warn", message, ...fields })),
};
const describe = (group: PaddleBackfillGroupReport): string => {
  const skipped = Object.entries(group.skipped)
    .map(([reason, count]) => `${reason}=${count}`)
    .join(", ");
  return `found ${group.found}, ${apply ? "assigned" : "would assign"} ${group.assigned}, skipped ${skipped || "none"}, failed ${group.failed}`;
};

console.log(
  apply
    ? `APPLY as ${role}: giving paddles.`
    : `DRY RUN as ${role}: nothing is written. Add --apply.`,
);
const report = await createSalePaddleBackfill(db, log).run({ apply, saleId });
for (const entry of report.sales) {
  console.log(`${entry.saleId}\t${entry.status}\t${entry.title}`);
  if (entry.saleSkipped) {
    console.log(`  left alone: ${entry.saleSkipped}`);
    continue;
  }
  console.log(`  approved registrations: ${describe(entry.approved)}`);
  console.log(`  bidders with commitments: ${describe(entry.committed)}`);
}
console.log(`Total, approved registrations: ${describe(report.totals.approved)}`);
console.log(`Total, bidders with commitments: ${describe(report.totals.committed)}`);

const failed = report.totals.approved.failed + report.totals.committed.failed;
process.exit(failed > 0 ? 1 : 0);
