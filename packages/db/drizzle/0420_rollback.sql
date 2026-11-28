-- Rollback for 0420_atg_white_label_sale_link. Drops the column; public buttons then open the
-- White Label home, as before. No other data depends on it.
BEGIN;

SET LOCAL lock_timeout = '30s';

ALTER TABLE "atg_auction_link" DROP COLUMN IF EXISTS "white_label_url";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814529600000;

COMMIT;
