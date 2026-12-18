-- Rollback for 0435_lot_enquiry. Roll the release back first: the new release writes lot
-- enquiries. Enquiries sent with intent 'lot' stay and become general enquiries (their message
-- is kept; the lot they were about is lost with the dropped table, which is the only copy of the
-- snapshot). The intent check returns to its previous list.
-- Safe when 0435 never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

DROP TABLE IF EXISTS "marketing_enquiry_lot";
UPDATE "marketing_enquiry" SET "intent" = 'general' WHERE "intent" = 'lot';
ALTER TABLE "marketing_enquiry" DROP CONSTRAINT IF EXISTS "marketing_enquiry_intent_check";
ALTER TABLE "marketing_enquiry" ADD CONSTRAINT "marketing_enquiry_intent_check"
  CHECK ("intent" IN (
    'general', 'private_sale_sell', 'private_sale_buy', 'buying', 'selling', 'shipping', 'press'
  ));

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815825600000;

COMMIT;
