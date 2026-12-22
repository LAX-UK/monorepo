-- Rollback for 0445_payment_held_money_received_at. Roll the release back first: a later release
-- reads this column. Dropping it loses only the marker (the charge id, the transfer figure and the
-- Stripe check still guard a held payment). Safe when 0445 never ran. Also removes this migration's
-- ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '30s';

ALTER TABLE IF EXISTS "payment" DROP COLUMN IF EXISTS "held_money_received_at";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1816689600000;

COMMIT;
