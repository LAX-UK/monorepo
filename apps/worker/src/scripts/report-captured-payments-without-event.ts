/**
 * Read-only: lists the captured payments that are on no payout and have no capture event (and no
 * recorded bank transfer), which a seller's payout cannot date, so they are never prepared. Prints
 * counts and payment ids only, and writes nothing.
 *
 *   DATABASE_URL=... pnpm --filter @auction/worker report:captured-payments-without-event
 */
import { createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import {
  type CapturedPaymentWithoutEvent,
  reportCapturedWithoutEvent,
} from "./report-captured-payments-without-event.plan.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL.");
  process.exit(1);
}
const db = createDb(url);

const result = await db.execute(sql`
  SELECT p.id AS payment_id,
         EXISTS (SELECT 1 FROM lot_fulfilment f
                  WHERE f.payment_id = p.id AND f.payment_cleared_at IS NOT NULL) AS has_cleared_at
    FROM payment p
   WHERE p.status = 'captured'
     AND NOT EXISTS (SELECT 1 FROM payout_line l WHERE l.payment_id = p.id AND l.kind = 'sale')
     AND NOT EXISTS (
       SELECT 1 FROM domain_events e
        WHERE e.aggregate_type = 'payment' AND e.aggregate_id = p.id::text
          AND e.event_type IN ('payment.captured', 'payment.bank_transfer_recorded'))
   ORDER BY p.id`);
const rows = (result as unknown as { rows: { payment_id: string; has_cleared_at: boolean }[] })
  .rows;
const report = reportCapturedWithoutEvent(
  rows.map(
    (row): CapturedPaymentWithoutEvent => ({
      paymentId: row.payment_id,
      hasClearedAt: row.has_cleared_at,
    }),
  ),
);
console.log("READ ONLY: nothing is written.");
for (const id of report.paymentIds) console.log(id);
console.log(
  `${report.total} captured payment(s) on no payout with no capture event; ${report.withClearedAt} have a recorded clearance time, ${report.withoutAnyDate} have no date at all.`,
);
process.exit(0);
