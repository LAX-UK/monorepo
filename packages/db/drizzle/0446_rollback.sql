-- Rollback for 0446_bid_invoice_follows_invoice. Roll the release back first: a later release reads
-- this column. Dropping it loses only the link from a re-invoiced sale to the credited invoice it
-- replaced (the invoices, their credit notes and the audit events stay). Safe when 0446 never ran.
-- Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '30s';

DROP INDEX IF EXISTS "bid_invoice_follows_invoice_uidx";

ALTER TABLE IF EXISTS "bid_invoice" DROP CONSTRAINT IF EXISTS "bid_invoice_follows_not_self_check";

ALTER TABLE IF EXISTS "bid_invoice" DROP COLUMN IF EXISTS "follows_invoice_id";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1816776000000;

COMMIT;
