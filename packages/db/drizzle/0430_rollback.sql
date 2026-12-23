-- Rollback for 0430_lax_auctions_joined_outbox_index. Safe when 0430 never ran. Removes only the
-- index and this migration's ledger row so a later deploy reapplies it; events already written stay.
-- DROP INDEX takes an ACCESS EXCLUSIVE lock for the moment of the drop; to avoid even that, run
--   DROP INDEX CONCURRENTLY IF EXISTS "identity_lifecycle_outbox_user_lax_auctions_joined_uid";
-- outside a transaction first, then this file.
BEGIN;

SET LOCAL lock_timeout = '5s';
DROP INDEX IF EXISTS "identity_lifecycle_outbox_user_lax_auctions_joined_uid";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815393600000;

COMMIT;
