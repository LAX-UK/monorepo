-- Rollback for 0440_zoho_books_connection_metadata. Roll the release back first: a later release
-- writes these columns. Dropping them loses who connected each organisation and when, and the
-- version counter; the sealed tokens are untouched. Safe when 0440 never ran. Also removes this
-- migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '30s';

DROP INDEX IF EXISTS "zoho_books_connection_legal_entity_uq";

ALTER TABLE IF EXISTS "zoho_books_connection"
  DROP CONSTRAINT IF EXISTS "zoho_books_connection_legal_entity_chk",
  DROP COLUMN IF EXISTS "organization_name",
  DROP COLUMN IF EXISTS "legal_entity",
  DROP COLUMN IF EXISTS "connected_by_user_id",
  DROP COLUMN IF EXISTS "connected_at",
  DROP COLUMN IF EXISTS "last_refreshed_at",
  DROP COLUMN IF EXISTS "row_version";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1816257600000;

COMMIT;
