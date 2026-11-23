-- Open editions get a collector share (docs/design/open-edition-collector-share.md): each batch of
-- new stock is divided by a ratio of whole numbers for the buyer of the original, the artist and
-- LAX (10 / 10 / 4 by default) instead of an artist percent.
--   shop_artwork gains open_ratio_buyer, open_ratio_artist and open_ratio_lax, set on open runs
--   only. Every existing open run is given the ratio equal to its percent with nothing for the
--   collector (50 % reads 0 / 50 / 50), which splits every batch exactly as before.
--   open_default_artist_pct is kept for the rollback and for the release still running while this
--   deploys; open runs now need the ratio or, from that release, the percent.
--   shop_edition_stock_batch gains buyer_count (prints the collector owns) and held_for_buyer_count
--   (LAX prints made from the collector's part while the original had not sold, counted in
--   lax_count too).
--   shop_edition gains held_for_buyer, true only on those LAX prints while the original is unsold,
--   and collector_hold_ended_at, set when the original sells and the hold ends (the print is
--   transferred to the collector, or stays LAX's because LAX had already sold it).
--   New prints are apportioned cumulatively within a ratio period (largest shortfall): the run's
--   open_ratio_period counts ratio changes, and each batch records the period it was apportioned
--   in (ratio_period). Existing runs and batches are period 0, so their history counts.
-- Additive: new columns are nullable or have a constant default (no table rewrite), the backfill
-- touches open runs only, and the running release neither reads nor writes the new columns. No new
-- tables; the worker's column-level SELECT grants for the Zoho mirror (migrate-roles.ts) gain the
-- ratio and held columns and are applied by db:roles after this migration. Checks are added NOT VALID and validated afterwards so
-- the scan does not hold the write lock.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "shop_artwork"
  ADD COLUMN IF NOT EXISTS "open_ratio_buyer" integer,
  ADD COLUMN IF NOT EXISTS "open_ratio_artist" integer,
  ADD COLUMN IF NOT EXISTS "open_ratio_lax" integer,
  ADD COLUMN IF NOT EXISTS "open_ratio_period" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE "shop_artwork"
SET "open_ratio_buyer" = 0,
    "open_ratio_artist" = "open_default_artist_pct",
    "open_ratio_lax" = 100 - "open_default_artist_pct"
WHERE "run_kind" = 'open'
  AND "open_default_artist_pct" IS NOT NULL
  AND "open_ratio_artist" IS NULL;
--> statement-breakpoint
ALTER TABLE "shop_artwork" DROP CONSTRAINT IF EXISTS "shop_artwork_run_open_ck";
--> statement-breakpoint
ALTER TABLE "shop_artwork" DROP CONSTRAINT IF EXISTS "shop_artwork_open_ratio_ck";
--> statement-breakpoint
-- Rule 5, as before but without requiring the percent: an open run has no size, no allocation and
-- no buyer prints; a limited run has no percent.
ALTER TABLE "shop_artwork"
  ADD CONSTRAINT "shop_artwork_run_open_ck" CHECK (
    ("run_kind" IS DISTINCT FROM 'open'
      OR ("run_role" <> 'proof' AND "run_size" IS NULL AND "alloc_buyer" IS NULL
        AND "alloc_artist" IS NULL AND "alloc_lax" IS NULL
        AND ("open_default_artist_pct" IS NULL OR "open_default_artist_pct" BETWEEN 0 AND 100)))
    AND ("run_kind" IS DISTINCT FROM 'limited' OR "open_default_artist_pct" IS NULL)
  ) NOT VALID,
  -- An open run carries its ratio (whole numbers, 0 or more, at least 1 in total) or, written by
  -- the release before this one, its percent. Nothing else carries a ratio.
  ADD CONSTRAINT "shop_artwork_open_ratio_ck" CHECK (
    ("run_kind" IS DISTINCT FROM 'open'
      OR ("open_ratio_buyer" IS NOT NULL AND "open_ratio_artist" IS NOT NULL
          AND "open_ratio_lax" IS NOT NULL
          AND "open_ratio_buyer" >= 0 AND "open_ratio_artist" >= 0 AND "open_ratio_lax" >= 0
          AND "open_ratio_buyer" + "open_ratio_artist" + "open_ratio_lax" >= 1)
      OR ("open_ratio_buyer" IS NULL AND "open_ratio_artist" IS NULL
          AND "open_ratio_lax" IS NULL AND "open_default_artist_pct" IS NOT NULL))
    AND ("run_kind" IS NOT DISTINCT FROM 'open'
      OR ("open_ratio_buyer" IS NULL AND "open_ratio_artist" IS NULL AND "open_ratio_lax" IS NULL))
  ) NOT VALID;
--> statement-breakpoint
ALTER TABLE "shop_artwork" VALIDATE CONSTRAINT "shop_artwork_run_open_ck";
--> statement-breakpoint
ALTER TABLE "shop_artwork" VALIDATE CONSTRAINT "shop_artwork_open_ratio_ck";
--> statement-breakpoint
ALTER TABLE "shop_edition_stock_batch"
  ADD COLUMN IF NOT EXISTS "buyer_count" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "held_for_buyer_count" integer DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS "ratio_period" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "shop_edition_stock_batch" DROP CONSTRAINT IF EXISTS "shop_edition_stock_batch_split_ck";
--> statement-breakpoint
-- Every existing batch has buyer_count = held_for_buyer_count = 0 and artist + LAX = quantity, so
-- the wider check holds for it.
ALTER TABLE "shop_edition_stock_batch"
  ADD CONSTRAINT "shop_edition_stock_batch_split_ck" CHECK (
    "artist_count" >= 0 AND "lax_count" >= 0 AND "buyer_count" >= 0
    AND "held_for_buyer_count" >= 0 AND "held_for_buyer_count" <= "lax_count"
    AND ("buyer_count" = 0 OR "held_for_buyer_count" = 0)
    AND "buyer_count" + "artist_count" + "lax_count" = "quantity"
  ) NOT VALID;
--> statement-breakpoint
ALTER TABLE "shop_edition_stock_batch" VALIDATE CONSTRAINT "shop_edition_stock_batch_split_ck";
--> statement-breakpoint
ALTER TABLE "shop_edition"
  ADD COLUMN IF NOT EXISTS "held_for_buyer" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "collector_hold_ended_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "shop_edition" DROP CONSTRAINT IF EXISTS "shop_edition_held_for_buyer_ck";
--> statement-breakpoint
-- Every existing print has held_for_buyer false and no hold end, so the check holds and is added
-- NOT VALID: no scan of shop_edition while it is locked. New and changed rows are checked from now
-- on. A held print is LAX's and its hold has not ended; a hold that ended left the print with the
-- collector (transferred) or with LAX (sold while held).
ALTER TABLE "shop_edition"
  ADD CONSTRAINT "shop_edition_held_for_buyer_ck" CHECK (
    ("held_for_buyer" = false OR ("allocation" = 'lax' AND "collector_hold_ended_at" IS NULL))
    AND ("collector_hold_ended_at" IS NULL
      OR "allocation" IN ('lax', 'original_buyer_entitlement'))
  ) NOT VALID;
