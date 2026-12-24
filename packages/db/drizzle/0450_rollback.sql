-- Rollback for 0450_closing_soon_email_lot. Roll the release back first: it reads and writes this
-- table. Dropping it loses the record of which lots a person was emailed about; the email outbox
-- keeps the lead lot of each email, but a lot that only sat in a list could be emailed again.
-- Safe when 0450 never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '30s';

DROP TABLE IF EXISTS "closing_soon_email_lot";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1817121600000;

COMMIT;
