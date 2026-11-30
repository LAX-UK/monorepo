-- Rollback for 0411_zoho_catalogue_sync. Roll back the application release first: the previous
-- release neither reads nor writes these tables. The dry-run reports and the watermarks are lost;
-- the next pass starts from the beginning. Nothing in Zoho or in LAX's catalogue depends on them.
BEGIN;

SET LOCAL lock_timeout = '30s';
DROP TABLE IF EXISTS "zoho_catalogue_sync_record";
DROP TABLE IF EXISTS "zoho_catalogue_sync_run";
DROP TABLE IF EXISTS "zoho_catalogue_sync_outcome";
DROP TABLE IF EXISTS "zoho_catalogue_sync_state";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813752000000;

COMMIT;
