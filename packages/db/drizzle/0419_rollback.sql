-- Rollback for 0419_shop_refund_submit_generation.
BEGIN;

ALTER TABLE "shop_refund" DROP CONSTRAINT IF EXISTS "shop_refund_submit_generation_nonnegative";
ALTER TABLE "shop_refund" DROP COLUMN IF EXISTS "submit_generation";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814443200000;

COMMIT;
