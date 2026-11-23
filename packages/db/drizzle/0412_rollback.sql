-- Rollback for 0412_zoho_catalogue_migration. Roll back the application release first: the previous
-- release neither reads nor writes these tables. The cut-over reports are lost, including the Zoho
-- values the apply recorded before it wrote; export them first (zoho:catalogue-master-migrate
-- --csv) if an apply has run. Nothing in Zoho or in LAX's catalogue depends on them.
BEGIN;

SET LOCAL lock_timeout = '30s';
DROP TABLE IF EXISTS "zoho_catalogue_migration_outcome";
DROP TABLE IF EXISTS "zoho_catalogue_migration_run";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813838400000;

COMMIT;
