-- Rollback for 0433_page_cover. Roll back the application release first: the previous release
-- neither reads nor writes the table. The chosen cover pictures are dropped with it and every
-- page then shows its department picture, latest sold lot or a plain title, as before. Also
-- removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "page_cover";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815652800000;

COMMIT;
