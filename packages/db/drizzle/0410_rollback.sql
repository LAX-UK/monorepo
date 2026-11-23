-- Rollback for 0410_open_edition_collector_share. Roll the release back first: the previous
-- release reads an open run's percent only. This release already writes that percent on every open
-- run it saves, and an open run in an order snapshot carries `defaultSplit` next to its ratio, so
-- the previous release reads both without this script; order snapshots need no repair. The update
-- below sets the percent again from the ratio (the artist's share, the collector's part folded
-- into LAX's: 10 / 10 / 4 reads 42 %), which also covers runs saved before that, so the previous
-- release keeps adding stock. Collector prints already created stay the buyer's, and LAX prints
-- held for the collector stay LAX's, and prints transferred to the collector when the original
-- sold stay the collector's; only the marks, the ratio periods and the batch counts go. Run
-- db:roles from the previous release afterwards so the worker's column grants match again. A
-- batch that gave the collector prints cannot satisfy the old two-way split check, so its
-- collector count is folded into its artist count first (the prints themselves keep their
-- owner). Also removes this migration's ledger row so a later deploy reapplies it; that reapply reads each run back from its
-- percent with nothing for the collector, so staff set the collector share again.
BEGIN;

SET LOCAL lock_timeout = '30s';

-- Re-runnable: each statement that reads a new column runs only while that column exists.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'shop_artwork'
       AND column_name = 'open_ratio_artist'
  ) THEN
    EXECUTE $sql$
      UPDATE "shop_artwork"
      SET "open_default_artist_pct" = round(
            100.0 * "open_ratio_artist"
              / ("open_ratio_buyer" + "open_ratio_artist" + "open_ratio_lax"))::int
      WHERE "run_kind" = 'open' AND "open_ratio_artist" IS NOT NULL
    $sql$;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'shop_edition_stock_batch'
       AND column_name = 'buyer_count'
  ) THEN
    EXECUTE $sql$
      UPDATE "shop_edition_stock_batch"
      SET "artist_count" = "artist_count" + "buyer_count", "buyer_count" = 0
      WHERE "buyer_count" > 0
    $sql$;
  END IF;
END $$;

ALTER TABLE "shop_edition" DROP CONSTRAINT IF EXISTS "shop_edition_held_for_buyer_ck";

ALTER TABLE "shop_edition"
  DROP COLUMN IF EXISTS "collector_hold_ended_at",
  DROP COLUMN IF EXISTS "held_for_buyer";

ALTER TABLE "shop_edition_stock_batch" DROP CONSTRAINT IF EXISTS "shop_edition_stock_batch_split_ck";

ALTER TABLE "shop_edition_stock_batch"
  DROP COLUMN IF EXISTS "ratio_period",
  DROP COLUMN IF EXISTS "held_for_buyer_count",
  DROP COLUMN IF EXISTS "buyer_count";

ALTER TABLE "shop_edition_stock_batch"
  ADD CONSTRAINT "shop_edition_stock_batch_split_ck" CHECK (
    "artist_count" >= 0 AND "lax_count" >= 0 AND "artist_count" + "lax_count" = "quantity"
  );

ALTER TABLE "shop_artwork"
  DROP CONSTRAINT IF EXISTS "shop_artwork_open_ratio_ck",
  DROP CONSTRAINT IF EXISTS "shop_artwork_run_open_ck";

ALTER TABLE "shop_artwork"
  DROP COLUMN IF EXISTS "open_ratio_period",
  DROP COLUMN IF EXISTS "open_ratio_lax",
  DROP COLUMN IF EXISTS "open_ratio_artist",
  DROP COLUMN IF EXISTS "open_ratio_buyer";

ALTER TABLE "shop_artwork"
  ADD CONSTRAINT "shop_artwork_run_open_ck" CHECK (
    ("run_kind" IS DISTINCT FROM 'open'
      OR ("run_role" <> 'proof' AND "run_size" IS NULL AND "alloc_buyer" IS NULL
        AND "alloc_artist" IS NULL AND "alloc_lax" IS NULL
        AND "open_default_artist_pct" IS NOT NULL
        AND "open_default_artist_pct" BETWEEN 0 AND 100))
    AND ("run_kind" IS DISTINCT FROM 'limited' OR "open_default_artist_pct" IS NULL)
  );

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813665600000;

COMMIT;
