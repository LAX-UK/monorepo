-- Rollback for 0421_payment_refund_reconcile_per_refund.
-- One row per payment is the old key. Where a payment now has several rows, the most recently
-- updated one is kept; the others are removed, so keep a copy of the table first if finance
-- still needs them.
BEGIN;

DELETE FROM "payment_refund_reconcile" r
USING "payment_refund_reconcile" newer
WHERE r."payment_id" = newer."payment_id"
  AND (r."updated_at", r."id") < (newer."updated_at", newer."id");

DROP INDEX IF EXISTS "payment_refund_reconcile_payment_no_refund_uidx";
DROP INDEX IF EXISTS "payment_refund_reconcile_payment_refund_uidx";
ALTER TABLE "payment_refund_reconcile" DROP CONSTRAINT IF EXISTS "payment_refund_reconcile_payment_id_unique";
ALTER TABLE "payment_refund_reconcile" ADD CONSTRAINT "payment_refund_reconcile_payment_id_unique" UNIQUE ("payment_id");

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814616000000;

COMMIT;
