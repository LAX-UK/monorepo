-- Rollback for 0439_accounting_copy_attempt. Roll the release back first: nothing may still read or
-- write the table. Only the record of failed PDF fetches goes (the previous release fetches every
-- tick, as before); stored copies are not touched. Safe when 0439 never ran. Also removes this
-- migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';
DROP TABLE IF EXISTS "accounting_document_copy_attempt";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1816171200000;

COMMIT;
