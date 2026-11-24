-- Zoho catalogue master, Bid items (design: docs/design/zoho-catalogue-master.md, sections 1.2,
-- 2.4, 5 and 10.3, PR 5). Additive: the running release neither reads nor writes what is new
-- here, and every new behaviour is behind ZOHO_BID_ITEMS_MODE (default off). The number is
-- provisional: it is renumbered at ship time after the migrations merged before it.
--   artwork_register.kind              gains `object`: a watch, jewel or object from Zoho Products,
--                                      with a LAX-OBJ stock code (10.3, approved 2026-11-23).
--   artwork_register.item_type         Zoho's Item_Type as LAX applied it; `artwork` for originals
--                                      and prints, and only those.
--   artwork_register.category_details  a Bid item's Zoho facts: materials, condition summary,
--                                      provenance and the category fields of section 5.
--   artwork_register.proposed_consignor  Zoho's Proposed_Consignor (a suggestion only, 1.2).
--   artwork_register.restricted_material(_cleared, _cleared_by, _cleared_at)
--                                      Zoho's Restricted_Material, and the value an Administrator
--                                      cleared in LAX. A clearance is for that value: the register
--                                      drops it when Zoho's value changes (question 9.7).
--   zoho_catalogue_hold.waits_for      gains `restricted_material_cleared`.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "artwork_register" DROP CONSTRAINT IF EXISTS "artwork_register_kind_check";
--> statement-breakpoint
ALTER TABLE "artwork_register" ADD CONSTRAINT "artwork_register_kind_check" CHECK ("kind" IN ('original', 'print', 'object'));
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
ALTER TABLE "zoho_catalogue_hold" DROP CONSTRAINT IF EXISTS "zoho_catalogue_hold_waits_for_check";
--> statement-breakpoint
ALTER TABLE "zoho_catalogue_hold" ADD CONSTRAINT "zoho_catalogue_hold_waits_for_check" CHECK (
  "waits_for" IN ('zoho_edit', 'basket_closed', 'original_in_register', 'reservation_done', 'restricted_material_cleared')
);
