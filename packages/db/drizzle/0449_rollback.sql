-- Rollback for 0449_bid_limits_persistence. Roll the release back first: nothing may still read or
-- write these columns or tables. Dropping them loses any per-sale and per-lot ceilings staff set,
-- the platform default setting, the record of used confirmation tokens, and the time a bidder
-- confirmed a large absentee maximum; no bid, lot or sale record is otherwise touched. Safe when
-- 0449 never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '30s';

DROP TABLE IF EXISTS "bid_large_confirmation_use";
DROP TABLE IF EXISTS "bid_bidding_setting";

ALTER TABLE IF EXISTS "absentee_bid" DROP COLUMN IF EXISTS "large_confirmed_at";
ALTER TABLE IF EXISTS "lot" DROP CONSTRAINT IF EXISTS "lot_bid_ceiling_range_check";
ALTER TABLE IF EXISTS "lot" DROP COLUMN IF EXISTS "bid_ceiling";
ALTER TABLE IF EXISTS "sale" DROP CONSTRAINT IF EXISTS "sale_bid_ceiling_range_check";
ALTER TABLE IF EXISTS "sale" DROP COLUMN IF EXISTS "bid_ceiling";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1817035200000;

COMMIT;
