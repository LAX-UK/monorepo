-- Rollback for 0420_atg_saleroom_link.
BEGIN;

ALTER TABLE "atg_auction_link" DROP COLUMN IF EXISTS "saleroom_url";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814529600000;

COMMIT;
