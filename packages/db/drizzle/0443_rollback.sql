-- Rollback for 0443_staff_department. Roll the release back first: a later release reads this
-- column. Dropping it loses each person's department (nothing else depends on it). Safe when 0443
-- never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '30s';

ALTER TABLE IF EXISTS "bid_user_profile" DROP COLUMN IF EXISTS "staff_department";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1816516800000;

COMMIT;
