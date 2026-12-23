-- Rollback for 0418_bid_max_auto_bid_set_at. Drops the column; the tie-break then falls back to
-- the earliest bid row with a maximum, as before. No other data depends on it.
BEGIN;

SET LOCAL lock_timeout = '30s';

ALTER TABLE "bid" DROP COLUMN IF EXISTS "max_auto_bid_set_at";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814356800000;

COMMIT;
