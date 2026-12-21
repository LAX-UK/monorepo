-- Rollback for 0442_home_metrics_indexes. Safe when 0442 never ran. Removes only the three indexes
-- and this migration's ledger row so a later deploy reapplies it; no data changes.
-- DROP INDEX takes an ACCESS EXCLUSIVE lock for the moment of the drop; to avoid even that, run
--   DROP INDEX CONCURRENTLY IF EXISTS "bid_created_at_idx";
--   DROP INDEX CONCURRENTLY IF EXISTS "sale_registration_requested_at_idx";
--   DROP INDEX CONCURRENTLY IF EXISTS "bid_invoice_raised_at_idx";
-- outside a transaction first, then this file.
BEGIN;

SET LOCAL lock_timeout = '5s';
DROP INDEX IF EXISTS "bid_created_at_idx";
DROP INDEX IF EXISTS "sale_registration_requested_at_idx";
DROP INDEX IF EXISTS "bid_invoice_raised_at_idx";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1816430400000;

COMMIT;
