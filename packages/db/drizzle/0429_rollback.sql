-- Rollback for 0429_payout_one_open_per_seller. Dropping the index only lets a second open payout
-- exist again; nothing is lost. The backfill may also have built the index, and it is dropped here
-- either way. Safe when 0429 never ran. Also removes this migration's ledger row so a later deploy
-- reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS "payout_one_open_per_seller_uidx";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815307200000;

COMMIT;
