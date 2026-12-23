-- Gallery print sales (design: docs/design/zoho-catalogue-master.md, section 2.3 and section 8 row 4,
-- the gallery print sale only). Staff record a print sold in person in LAX Admin's "Record a sale
-- made outside the shop" dialog. The sale is a shop order with the new sales channel `gallery`, so
-- the edition, invoice, VAT, fulfilment and the Zoho order mirror are the online order's own; this
-- migration adds only what the gallery needs on top:
--   shop_sales_channel        gains 'gallery' (PostgreSQL cannot drop it again: see the rollback).
--   shop_gallery_payment_method  card terminal, bank transfer or cash.
--   shop_gallery_sale         one row per gallery order: how the buyer paid, the terminal or transfer
--                             reference staff reconcile against, the client (none for a walk-in),
--                             and when it was paid in full (Sold) or cancelled while Reserved. The
--                             method is asked when the sale is paid in full, so a Reserved sale may
--                             have none yet; a paid one always has one.
-- Additive: the running release neither reads nor writes the new table, and never sees an order
-- with the new channel until the new shop-api records one. The new label is not used in this
-- migration, so it is safe inside the migration's transaction.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
ALTER TYPE "public"."shop_sales_channel" ADD VALUE IF NOT EXISTS 'gallery';
--> statement-breakpoint
-- `gallery` is where an order was made. A work is offered, and an original sold, on the Shop or
-- lax.art only, so the two other columns of the type never take it. Compared as text, which does
-- not use the new label. Added NOT VALID, then validated, so the scan holds no write lock.
ALTER TABLE "shop_artwork" DROP CONSTRAINT IF EXISTS "shop_artwork_sales_channel_not_gallery";
--> statement-breakpoint
ALTER TABLE "shop_artwork" ADD CONSTRAINT "shop_artwork_sales_channel_not_gallery"
  CHECK ("sales_channel"::text <> 'gallery') NOT VALID;
--> statement-breakpoint
ALTER TABLE "shop_artwork" VALIDATE CONSTRAINT "shop_artwork_sales_channel_not_gallery";
--> statement-breakpoint
ALTER TABLE "shop_original_sale" DROP CONSTRAINT IF EXISTS "shop_original_sale_sales_channel_not_gallery";
--> statement-breakpoint
ALTER TABLE "shop_original_sale" ADD CONSTRAINT "shop_original_sale_sales_channel_not_gallery"
  CHECK ("sales_channel"::text <> 'gallery') NOT VALID;
--> statement-breakpoint
ALTER TABLE "shop_original_sale" VALIDATE CONSTRAINT "shop_original_sale_sales_channel_not_gallery";
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."shop_gallery_payment_method" AS ENUM ('card_terminal', 'bank_transfer', 'cash');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "shop_gallery_sale" (
  "order_id" uuid PRIMARY KEY NOT NULL,
  "payment_method" "shop_gallery_payment_method",
  "payment_reference" text,
  "client_party_id" uuid,
  "recorded_by_subject_id" text NOT NULL,
  "paid_in_full_at" timestamp with time zone,
  "paid_in_full_by_subject_id" text,
  "cancelled_at" timestamp with time zone,
  "cancelled_by_subject_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "shop_gallery_sale_order_id_shop_order_id_fk"
    FOREIGN KEY ("order_id") REFERENCES "public"."shop_order"("id") ON DELETE restrict,
  CONSTRAINT "shop_gallery_sale_client_party_id_shop_party_id_fk"
    FOREIGN KEY ("client_party_id") REFERENCES "public"."shop_party"("id") ON DELETE restrict,
  CONSTRAINT "shop_gallery_sale_reference_length" CHECK (
    "payment_reference" IS NULL OR char_length("payment_reference") BETWEEN 1 AND 120
  ),
  CONSTRAINT "shop_gallery_sale_paid_has_method" CHECK (
    "paid_in_full_at" IS NULL OR "payment_method" IS NOT NULL
  ),
  CONSTRAINT "shop_gallery_sale_paid_or_cancelled" CHECK (
    "paid_in_full_at" IS NULL OR "cancelled_at" IS NULL
  )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shop_gallery_sale_method_created_idx"
  ON "shop_gallery_sale" ("payment_method", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shop_gallery_sale_client_idx"
  ON "shop_gallery_sale" ("client_party_id") WHERE "client_party_id" IS NOT NULL;
