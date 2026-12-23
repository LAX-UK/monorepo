-- Rollback for 0425_atg_auction_remote_state. Roll back the release first, then this: the worker
-- writes these columns on every poll. Drops the stored auction read (the next poll after a
-- re-apply fills it again) and removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "atg_auction_link"
  DROP COLUMN IF EXISTS "remote_ends_at",
  DROP COLUMN IF EXISTS "remote_starts_at",
  DROP COLUMN IF EXISTS "remote_missing_at",
  DROP COLUMN IF EXISTS "remote_status_code",
  DROP COLUMN IF EXISTS "remote_approved",
  DROP COLUMN IF EXISTS "remote_published",
  DROP COLUMN IF EXISTS "remote_checked_at";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814961600000;

COMMIT;
