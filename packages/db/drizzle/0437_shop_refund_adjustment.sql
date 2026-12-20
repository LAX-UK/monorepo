-- Refund adjustments on artist payouts, data only (design docs/design/shop-partial-refund-review.md).
-- Nothing reads or writes any of this yet: the previous release runs unchanged against
-- this schema.
--
-- 1. shop_payout_refund_adjustment: one row per refund per payout, with this payout's share of the
--    refund, the split the rules proposed, the split in force once reviewed, and who reviewed it.
--    A row waiting for the refund, failed, or waiting for review will hold the payout.
-- 2. shop_payout_ledger.refunded_pence (default 0) and a check that net = gross - deductions -
--    refunded, with refunded no more than gross - deductions. Every payout row is written with
--    net = gross and deductions = 0, so the check holds for existing rows as they are; the
--    constraint is added NOT VALID and then validated, so the migration stops, changing nothing,
--    if any row disagrees.
-- 3. shop_refund.purpose: what a refund is for. Existing rows are 'not_stated'.
--
-- Roles (db:roles): shop_app has full DML on the new table, like the other Shop commerce tables;
-- api_app and worker_app have nothing on it. worker_app can also read shop_payout_ledger.refunded_pence.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "shop_refund_purpose" AS ENUM
    ('item', 'frame', 'delivery', 'goodwill', 'whole_order', 'not_stated');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "shop_refund_adjustment_status" AS ENUM
    ('waiting_for_refund', 'refund_failed', 'to_review', 'reviewed', 'applied', 'void');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
ALTER TABLE "shop_refund"
  ADD COLUMN IF NOT EXISTS "purpose" "shop_refund_purpose" DEFAULT 'not_stated' NOT NULL;
--> statement-breakpoint
ALTER TABLE "shop_payout_ledger"
  ADD COLUMN IF NOT EXISTS "refunded_pence" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "shop_payout_ledger" DROP CONSTRAINT IF EXISTS "shop_payout_ledger_net_refunded_check";
--> statement-breakpoint
ALTER TABLE "shop_payout_ledger" ADD CONSTRAINT "shop_payout_ledger_net_refunded_check" CHECK (
  "refunded_pence" >= 0
  AND "refunded_pence" <= "gross_pence" - "deductions_pence"
  AND "net_pence" = "gross_pence" - "deductions_pence" - "refunded_pence"
) NOT VALID;
--> statement-breakpoint
ALTER TABLE "shop_payout_ledger" VALIDATE CONSTRAINT "shop_payout_ledger_net_refunded_check";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "shop_payout_refund_adjustment" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "payout_id" uuid NOT NULL,
  "refund_id" uuid NOT NULL,
  "share_pence" integer NOT NULL,
  "default_artist_pence" integer,
  "default_delivery_pence" integer,
  "default_goodwill_pence" integer,
  "artist_pence" integer,
  "delivery_pence" integer,
  "goodwill_pence" integer,
  "status" "shop_refund_adjustment_status" NOT NULL,
  "reopened_reason" text,
  "reviewed_by_subject_id" text,
  "reviewed_at" timestamp with time zone,
  "review_note" text,
  "version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "shop_payout_refund_adjustment_payout_id_fk"
    FOREIGN KEY ("payout_id") REFERENCES "shop_payout_ledger"("id") ON DELETE restrict,
  CONSTRAINT "shop_payout_refund_adjustment_refund_id_fk"
    FOREIGN KEY ("refund_id") REFERENCES "shop_refund"("id") ON DELETE restrict,
  CONSTRAINT "shop_payout_refund_adjustment_share_check" CHECK ("share_pence" > 0),
  CONSTRAINT "shop_payout_refund_adjustment_amounts_check" CHECK (
    coalesce("default_artist_pence", 0) >= 0 AND coalesce("default_delivery_pence", 0) >= 0
    AND coalesce("default_goodwill_pence", 0) >= 0 AND coalesce("artist_pence", 0) >= 0
    AND coalesce("delivery_pence", 0) >= 0 AND coalesce("goodwill_pence", 0) >= 0
  ),
  CONSTRAINT "shop_payout_refund_adjustment_default_split_check" CHECK (
    ("default_artist_pence" IS NULL) = ("default_delivery_pence" IS NULL)
    AND ("default_artist_pence" IS NULL) = ("default_goodwill_pence" IS NULL)
    AND ("default_artist_pence" IS NULL
      OR "default_artist_pence" + "default_delivery_pence" + "default_goodwill_pence" = "share_pence")
  ),
  CONSTRAINT "shop_payout_refund_adjustment_split_check" CHECK (
    ("artist_pence" IS NULL) = ("delivery_pence" IS NULL)
    AND ("artist_pence" IS NULL) = ("goodwill_pence" IS NULL)
    AND ("artist_pence" IS NULL
      OR "artist_pence" + "delivery_pence" + "goodwill_pence" = "share_pence")
  ),
  CONSTRAINT "shop_payout_refund_adjustment_reviewed_check" CHECK (
    ("reviewed_by_subject_id" IS NULL) = ("reviewed_at" IS NULL)
    AND ("reviewed_by_subject_id" IS NOT NULL) = ("status" = 'reviewed')
    AND ("review_note" IS NULL OR "reviewed_by_subject_id" IS NOT NULL)
  ),
  CONSTRAINT "shop_payout_refund_adjustment_final_split_check" CHECK (
    "status" NOT IN ('reviewed', 'applied')
    OR ("artist_pence" IS NOT NULL AND "delivery_pence" IS NOT NULL AND "goodwill_pence" IS NOT NULL)
  ),
  CONSTRAINT "shop_payout_refund_adjustment_reopened_reason_check"
    CHECK ("reopened_reason" IS NULL OR "reopened_reason" = 'refund_reversed')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "shop_payout_refund_adjustment_payout_refund_uid"
  ON "shop_payout_refund_adjustment" ("payout_id", "refund_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shop_payout_refund_adjustment_refund_idx"
  ON "shop_payout_refund_adjustment" ("refund_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shop_payout_refund_adjustment_holding_idx"
  ON "shop_payout_refund_adjustment" ("status")
  WHERE "status" IN ('waiting_for_refund', 'refund_failed', 'to_review');
