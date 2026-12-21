-- Rollback for 0441_shop_refund_replaced_by. Roll the release back first: a later release writes
-- this column. Dropping it loses which refund replaced each closed failed refund (the audit log
-- still records it). Safe when 0441 never ran. Also removes this migration's ledger row so a later
-- deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '30s';

DROP INDEX IF EXISTS "shop_refund_replaced_by_uid";
ALTER TABLE "shop_refund" DROP COLUMN IF EXISTS "replaced_by_refund_id";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1816344000000;

COMMIT;
