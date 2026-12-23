-- Zoho catalogue master, Bid items (design: docs/design/zoho-catalogue-master.md, sections 1.2,
-- 2.4, 5 and 10.3, PR 5). Additive: the running release neither reads nor writes what is new
-- here, and every new behaviour is behind ZOHO_BID_ITEMS_MODE (default off). Numbered after
-- 0414 (#1689) and 0415 (#1693).
--   artwork_register.kind              gains `object`: a watch, jewel or object from Zoho Products,
--                                      with a LAX-OBJ stock code (10.3, approved 2026-11-23); the
--                                      stock code check accepts OBJ, for objects only.
--   artwork_register.item_type         Zoho's Item_Type as LAX applied it; `artwork` for originals
--                                      and prints, and only those.
--   artwork_register.category_details  a Bid item's Zoho facts: materials, condition summary,
--                                      provenance and the category fields of section 5.
--   artwork_register.proposed_consignor  Zoho's Proposed_Consignor (a suggestion only, 1.2).
--   artwork_register.restricted_material(_cleared, _cleared_by, _cleared_at)
--                                      Zoho's Restricted_Material, and the value an Administrator
--                                      cleared in LAX. A clearance is for that value: the register
--                                      drops it when Zoho's value changes (question 9.7).
--   artwork_register_event.type        gains `restricted_material_cleared` and
--                                      `restricted_material_clearance_lapsed` (the history).
--   zoho_catalogue_hold.waits_for      gains `restricted_material_cleared`.
--   category                           gains `design-decorative-arts` (the department in
--                                      @auction/domain), the default LAX Bid category of a Bid
--                                      object: until now it existed only in the dev and demo seeds,
--                                      so an object's lot got no category in production. Same id
--                                      as the seeds; nothing is written when it is already there.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "artwork_register" DROP CONSTRAINT IF EXISTS "artwork_register_kind_check";
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD CONSTRAINT "artwork_register_kind_check" CHECK ("kind" IN ('original', 'print', 'object'));
--> statement-breakpoint
ALTER TABLE "artwork_register" DROP CONSTRAINT IF EXISTS "artwork_register_stock_code_check";
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD CONSTRAINT "artwork_register_stock_code_check" CHECK (
  "stock_code" ~ '^LAX-(ORI|PRI|PRT|OBJ)-[A-Z0-9]{1,6}-[A-Z0-9]{1,6}-[0-9]{2}-[0-9]{4}$'
  AND (("kind" = 'original') = ("stock_code" LIKE 'LAX-ORI-%'))
  AND (("kind" = 'object') = ("stock_code" LIKE 'LAX-OBJ-%'))
);
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD COLUMN IF NOT EXISTS "item_type" text DEFAULT 'artwork' NOT NULL;
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD COLUMN IF NOT EXISTS "category_details" jsonb;
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD COLUMN IF NOT EXISTS "proposed_consignor" jsonb;
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD COLUMN IF NOT EXISTS "restricted_material" text;
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD COLUMN IF NOT EXISTS "restricted_material_cleared" text;
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD COLUMN IF NOT EXISTS "restricted_material_cleared_by" text;
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD COLUMN IF NOT EXISTS "restricted_material_cleared_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD CONSTRAINT "artwork_register_item_type_check" CHECK (
  "item_type" IN ('artwork', 'watch', 'jewellery', 'object')
  AND ("kind" = 'object') = ("item_type" <> 'artwork')
);
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD CONSTRAINT "artwork_register_bid_item_check" CHECK (
  "kind" = 'object' OR (
    "category_details" IS NULL AND "proposed_consignor" IS NULL
    AND "restricted_material" IS NULL AND "restricted_material_cleared" IS NULL
  )
);
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD CONSTRAINT "artwork_register_restricted_clearance_check" CHECK (
  ("restricted_material_cleared" IS NULL) = ("restricted_material_cleared_by" IS NULL)
  AND ("restricted_material_cleared" IS NULL) = ("restricted_material_cleared_at" IS NULL)
  AND ("restricted_material_cleared" IS NULL OR "restricted_material_cleared" = "restricted_material")
);
--> statement-breakpoint
ALTER TABLE "artwork_register_event" DROP CONSTRAINT IF EXISTS "artwork_register_event_type_check";
--> statement-breakpoint
ALTER TABLE "artwork_register_event" ADD CONSTRAINT "artwork_register_event_type_check" CHECK (
  "type" IN (
    'created', 'offer_moved', 'zoho_change_applied', 'conflict_recorded', 'conflict_resolved',
    'zoho_writeback_recorded', 'move_confirmed', 'lax_art_draft_created',
    'zoho_link_linked', 'zoho_link_unlinked',
    'sold_while_live_raised', 'sold_while_live_resolved', 'sold_while_live_overridden',
    'gallery_sale_recorded', 'gallery_sale_reopened',
    'location_moved',
    'restricted_material_cleared', 'restricted_material_clearance_lapsed'
  )
) NOT VALID;
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_hold" DROP CONSTRAINT IF EXISTS "zoho_catalogue_hold_waits_for_check";
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_hold" ADD CONSTRAINT "zoho_catalogue_hold_waits_for_check" CHECK (
  "waits_for" IN ('zoho_edit', 'basket_closed', 'original_in_register', 'reservation_done', 'restricted_material_cleared')
);
--> statement-breakpoint
INSERT INTO "category" ("id", "name", "slug", "sort_order")
VALUES ('c1000016-0000-4000-8000-000000000016', 'Design & Decorative Arts', 'design-decorative-arts', 16)
ON CONFLICT DO NOTHING;
