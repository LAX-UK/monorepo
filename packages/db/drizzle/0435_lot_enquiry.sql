-- Lot enquiries: an enquiry can say which lot it is about (design docs/design/lot-enquiries.md,
-- decisions LE1, LE3, LE12).
--
-- 1. marketing_enquiry gets a new intent, 'lot'. Existing rows keep their intent: nothing is
--    backfilled (LE12), so every enquiry sent before this shows as it always did.
-- 2. marketing_enquiry_lot holds the lot of a lot enquiry: the live link (lot_id, cleared if the
--    lot is deleted) and a snapshot of the lot as it was when the enquiry was sent (number, title,
--    artist, sale, estimate in minor units, first picture). The snapshot is written in the same
--    transaction as the enquiry and never updated. It holds no personal data.
--
-- The migration is additive: the previous release neither reads nor writes the new table and
-- never writes intent 'lot', so it runs unchanged against this schema. The intent check is
-- widened (a superset), so every existing row stays valid; it is added NOT VALID and validated in
-- the next statement, and marketing_enquiry is small.
--
-- Roles (db:roles): api_app has the default table privileges on the new table, as on the other
-- enquiry tables; worker_app reads it (WORKER_READ_TABLES), like the enquiry it belongs to.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "marketing_enquiry" DROP CONSTRAINT IF EXISTS "marketing_enquiry_intent_check";
--> statement-breakpoint
ALTER TABLE "marketing_enquiry" ADD CONSTRAINT "marketing_enquiry_intent_check"
  CHECK ("intent" IN (
    'general', 'private_sale_sell', 'private_sale_buy', 'lot', 'buying', 'selling', 'shipping',
    'press'
  )) NOT VALID;
--> statement-breakpoint
ALTER TABLE "marketing_enquiry" VALIDATE CONSTRAINT "marketing_enquiry_intent_check";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_enquiry_lot" (
  "enquiry_id" uuid PRIMARY KEY NOT NULL,
  "lot_id" uuid,
  "lot_number" integer,
  "title" text NOT NULL,
  "artist_name" text,
  "sale_id" uuid NOT NULL,
  "sale_title" text NOT NULL,
  "estimate_low_minor" bigint,
  "estimate_high_minor" bigint,
  "estimate_currency" text,
  "picture_path" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "marketing_enquiry_lot_enquiry_id_fk"
    FOREIGN KEY ("enquiry_id") REFERENCES "marketing_enquiry"("id") ON DELETE cascade,
  CONSTRAINT "marketing_enquiry_lot_lot_id_lot_id_fk"
    FOREIGN KEY ("lot_id") REFERENCES "lot"("id") ON DELETE set null,
  CONSTRAINT "marketing_enquiry_lot_estimate_check" CHECK (
    ("estimate_low_minor" IS NULL) = ("estimate_high_minor" IS NULL)
    AND ("estimate_low_minor" IS NULL) = ("estimate_currency" IS NULL)
    AND ("estimate_low_minor" IS NULL
      OR ("estimate_low_minor" >= 0 AND "estimate_high_minor" >= "estimate_low_minor"))
  ),
  CONSTRAINT "marketing_enquiry_lot_currency_check"
    CHECK ("estimate_currency" IS NULL OR "estimate_currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_enquiry_lot_lot_id_idx"
  ON "marketing_enquiry_lot" ("lot_id") WHERE "lot_id" IS NOT NULL;
