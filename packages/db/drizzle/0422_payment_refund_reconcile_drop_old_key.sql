-- Contract step of 0421: a payment may now have a queued refund row per Stripe refund, so the old
-- one-row-per-payment key goes. Ships only after the release that writes by payment and refund
-- (the 0421 release) is live everywhere: the previous release's ON CONFLICT (payment_id) needs
-- this key and fails without it. The two partial unique indexes from 0421 are the key from here on.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "payment_refund_reconcile" DROP CONSTRAINT IF EXISTS "payment_refund_reconcile_payment_id_unique";
