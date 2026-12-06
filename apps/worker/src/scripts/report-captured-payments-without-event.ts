/**
 * Read-only: lists the captured payments that are on no payout and have no capture event, which a
 * seller's payout cannot date from a capture, so they are never prepared unless a bank transfer was
 * recorded for them. Prints counts and payment ids only, and writes nothing. A payment that has a
 * Stripe reference and also a recorded bank transfer, but no capture event, is counted separately.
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
                  WHERE f.payment_id = p.id AND f.payment_cleared_at IS NOT NULL) AS has_cleared_at,
         EXISTS (SELECT 1 FROM domain_events e
                  WHERE e.aggregate_type = 'payment' AND e.aggregate_id = p.id::text
                    AND e.event_type = 'payment.bank_transfer_recorded') AS has_bank_transfer_event,
         (p.stripe_charge_id IS NOT NULL OR p.stripe_payment_intent_id IS NOT NULL) AS has_stripe_reference
    FROM payment p
   WHERE p.status = 'captured'
     AND NOT EXISTS (SELECT 1 FROM payout_line l WHERE l.payment_id = p.id AND l.kind = 'sale')
     AND NOT EXISTS (
       SELECT 1 FROM domain_events e
        WHERE e.aggregate_type = 'payment' AND e.aggregate_id = p.id::text
          AND e.event_type = 'payment.captured')
   ORDER BY p.id`);
type Row = {
  payment_id: string;
  has_cleared_at: boolean;
  has_bank_transfer_event: boolean;
  has_stripe_reference: boolean;
};
const rows = (result as unknown as { rows: Row[] }).rows;
const report = reportCapturedWithoutEvent(
  rows.map(
    (r): CapturedPaymentWithoutEvent => ({
      paymentId: r.payment_id,
      hasClearedAt: r.has_cleared_at,
      hasBankTransferEvent: r.has_bank_transfer_event,
      hasStripeReference: r.has_stripe_reference,
    }),
  ),
);
console.log("READ ONLY: nothing is written.");
for (const id of report.paymentIds) console.log(id);
console.log(
  `${report.total} captured payment(s) on no payout with no capture event and no recorded bank transfer; ${report.withClearedAt} have a recorded clearance time, ${report.withoutAnyDate} have no date at all.`,
);
console.log(
  `${report.stripeAndBankTransfer.count} captured payment(s) have a Stripe reference and a recorded bank transfer but no capture event:`,
);
for (const id of report.stripeAndBankTransfer.paymentIds) console.log(id);
process.exit(0);
