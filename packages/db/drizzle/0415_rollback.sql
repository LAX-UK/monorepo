-- Rollback for 0415_artwork_code_registry_append_only. Nothing to roll back in the release: no
-- application code depends on the triggers (the roles' grants already refuse UPDATE and DELETE).
-- The registries and every code in them are kept; only the database-level guard is removed.
-- Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '30s';

DROP TRIGGER IF EXISTS "artwork_code_registry_artist_append_only" ON "artwork_code_registry_artist";
DROP TRIGGER IF EXISTS "artwork_code_registry_artist_no_truncate" ON "artwork_code_registry_artist";
DROP TRIGGER IF EXISTS "artwork_code_registry_collection_append_only" ON "artwork_code_registry_collection";
DROP TRIGGER IF EXISTS "artwork_code_registry_collection_no_truncate" ON "artwork_code_registry_collection";
DROP TRIGGER IF EXISTS "artwork_code_registry_maker_append_only" ON "artwork_code_registry_maker";
DROP TRIGGER IF EXISTS "artwork_code_registry_maker_no_truncate" ON "artwork_code_registry_maker";
DROP FUNCTION IF EXISTS artwork_code_registry_append_only();

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814097600000;

COMMIT;
