-- Rollback for 0415_zoho_bid_items. Roll back the application release first: the previous
-- release neither reads nor writes what 0415 adds. Refused while the register holds a Bid item
-- (kind object): those rows, their stock codes and the lots made from them cannot be rolled back by
-- dropping columns; turn ZOHO_BID_ITEMS_MODE off and decide with the owner first. Restricted
-- material holds are closed as the record gone; the hold history stays.
BEGIN;

SET LOCAL lock_timeout = '30s';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "artwork_register" WHERE "kind" = 'object') THEN
    RAISE EXCEPTION '0415 rollback refused: the artwork register holds Bid items (kind object)';
  END IF;
END $$;
UPDATE "zoho_catalogue_hold"
  SET "closed_at" = now(), "closed_by" = 'record_gone', "waits_for" = 'zoho_edit'
  WHERE "waits_for" = 'restricted_material_cleared';
ALTER TABLE "zoho_catalogue_hold" DROP CONSTRAINT IF EXISTS "zoho_catalogue_hold_waits_for_check";
ALTER TABLE "zoho_catalogue_hold" ADD CONSTRAINT "zoho_catalogue_hold_waits_for_check" CHECK (
  "waits_for" IN ('zoho_edit', 'basket_closed', 'original_in_register', 'reservation_done')
);
ALTER TABLE "artwork_register" DROP CONSTRAINT IF EXISTS "artwork_register_restricted_clearance_check";
ALTER TABLE "artwork_register" DROP CONSTRAINT IF EXISTS "artwork_register_bid_item_check";
ALTER TABLE "artwork_register" DROP CONSTRAINT IF EXISTS "artwork_register_item_type_check";
ALTER TABLE "artwork_register" DROP COLUMN IF EXISTS "restricted_material_cleared_at";
ALTER TABLE "artwork_register" DROP COLUMN IF EXISTS "restricted_material_cleared_by";
ALTER TABLE "artwork_register" DROP COLUMN IF EXISTS "restricted_material_cleared";
ALTER TABLE "artwork_register" DROP COLUMN IF EXISTS "restricted_material";
ALTER TABLE "artwork_register" DROP COLUMN IF EXISTS "proposed_consignor";
ALTER TABLE "artwork_register" DROP COLUMN IF EXISTS "category_details";
ALTER TABLE "artwork_register" DROP COLUMN IF EXISTS "item_type";
ALTER TABLE "artwork_register" DROP CONSTRAINT IF EXISTS "artwork_register_kind_check";
ALTER TABLE "artwork_register" ADD CONSTRAINT "artwork_register_kind_check" CHECK ("kind" IN ('original', 'print'));
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814011200000;

COMMIT;
