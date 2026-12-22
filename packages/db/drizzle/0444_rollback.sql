-- Rollback for 0444_marketing_consent_record. Roll the release back first: nothing may still read
-- or write the table. Only the carried marketing choices go; no payment or identity record is
-- touched, and conversions that depended on them are simply no longer built. Safe when 0444 never
-- ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "marketing_consent_record";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1816603200000;

COMMIT;
