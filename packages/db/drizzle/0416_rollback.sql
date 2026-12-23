-- Rollback for 0416_zoho_bid_items. Roll back the application release first: the previous release
-- neither reads nor writes what 0416 adds. Refused while the register holds a Bid item (kind
-- object): those rows, their stock codes and the lots made from them cannot be rolled back by
-- dropping columns; turn ZOHO_BID_ITEMS_MODE off and decide with the owner first. Restricted
-- material holds are closed as the record gone; the hold history stays. The
-- `design-decorative-arts` category stays: it is a known LAX Bid department that lots may already
-- use (lot_categories refuses its delete).
BEGIN;

SET LOCAL lock_timeout = '30s';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "artwork_register" WHERE "kind" = 'object') THEN
    RAISE EXCEPTION '0416 rollback refused: the artwork register holds Bid items (kind object)';
  END IF;
END $$;
-- The hold store of 0413 is changed only where it still exists (a rollback past it has already
-- dropped it).
DO $$
BEGIN
  IF to_regclass('public.zoho_catalogue_hold') IS NOT NULL THEN
    UPDATE "zoho_catalogue_hold"
      SET "closed_at" = now(), "closed_by" = 'record_gone', "waits_for" = 'zoho_edit'
      WHERE "waits_for" = 'restricted_material_cleared';
    ALTER TABLE "zoho_catalogue_hold" DROP CONSTRAINT IF EXISTS "zoho_catalogue_hold_waits_for_check";
    ALTER TABLE "zoho_catalogue_hold" ADD CONSTRAINT "zoho_catalogue_hold_waits_for_check" CHECK (
      "waits_for" IN ('zoho_edit', 'basket_closed', 'original_in_register', 'reservation_done')
    );
  END IF;
END $$;
ALTER TABLE "artwork_register_event" DROP CONSTRAINT IF EXISTS "artwork_register_event_type_check";
ALTER TABLE "artwork_register_event" ADD CONSTRAINT "artwork_register_event_type_check" CHECK (
  "type" IN (
    'created', 'offer_moved', 'zoho_change_applied', 'conflict_recorded', 'conflict_resolved',
    'zoho_writeback_recorded', 'move_confirmed', 'lax_art_draft_created',
    'zoho_link_linked', 'zoho_link_unlinked',
    'sold_while_live_raised', 'sold_while_live_resolved', 'sold_while_live_overridden',
    'gallery_sale_recorded', 'gallery_sale_reopened',
    'location_moved'
  )
) NOT VALID;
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
ALTER TABLE "artwork_register" DROP CONSTRAINT IF EXISTS "artwork_register_stock_code_check";
ALTER TABLE "artwork_register" ADD CONSTRAINT "artwork_register_stock_code_check" CHECK (
  "stock_code" ~ '^LAX-(ORI|PRI|PRT)-[A-Z0-9]{1,6}-[A-Z0-9]{1,6}-[0-9]{2}-[0-9]{4}$'
  AND (("kind" = 'original') = ("stock_code" LIKE 'LAX-ORI-%'))
);
ALTER TABLE "artwork_register" DROP CONSTRAINT IF EXISTS "artwork_register_kind_check";
ALTER TABLE "artwork_register" ADD CONSTRAINT "artwork_register_kind_check" CHECK ("kind" IN ('original', 'print'));
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814184000000;

COMMIT;
