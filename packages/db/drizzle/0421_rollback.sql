-- Rollback for 0421_payment_refund_reconcile_per_refund.
-- One row per payment is the old key. Where a payment has several rows, the one kept is the one
-- finance still has to act on (not reconciled), then the most recently updated, then the highest
-- id, so a flagged refund is never dropped in favour of a newer settled one. Every removed row is
-- copied first, in this transaction, into "payment_refund_reconcile_0421_removed" (created if
-- missing; later rollbacks add to it), so finance can still read them.
BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "payment_refund_reconcile_0421_removed" (LIKE "payment_refund_reconcile");

WITH ranked AS (
  SELECT "id",
    row_number() OVER (
      PARTITION BY "payment_id"
      ORDER BY ("reconciled_at" IS NULL) DESC, "updated_at" DESC, "id" DESC
    ) AS "rank"
  FROM "payment_refund_reconcile"
), removed AS (
  DELETE FROM "payment_refund_reconcile" r
  USING ranked
  WHERE r."id" = ranked."id" AND ranked."rank" > 1
  RETURNING r.*
)
INSERT INTO "payment_refund_reconcile_0421_removed" SELECT * FROM removed;

DROP INDEX IF EXISTS "payment_refund_reconcile_payment_no_refund_uidx";
DROP INDEX IF EXISTS "payment_refund_reconcile_payment_refund_uidx";
ALTER TABLE "payment_refund_reconcile" DROP CONSTRAINT IF EXISTS "payment_refund_reconcile_payment_id_unique";
ALTER TABLE "payment_refund_reconcile" ADD CONSTRAINT "payment_refund_reconcile_payment_id_unique" UNIQUE ("payment_id");

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814616000000;

COMMIT;
