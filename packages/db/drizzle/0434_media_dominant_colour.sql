-- The main colour of each stored picture, so a card can show a plate in the work's own colour
-- while the picture loads: the blur preview first, then this colour, then the hatched placeholder.
--
-- media_asset.dominant_hex (Bid) and shop_media_asset.dominant_hex (Shop and Art) hold the colour
-- as lowercase `#rrggbb`. Both columns are additive and empty for every existing row: the previous
-- release neither reads nor writes them and every row it inserts is valid. The image worker and the
-- Shop upload fill the column from now on, and a backfill fills the rows that were there before.
--
-- Roles (db:roles): nothing changes. Neither table has column-level grants: media_asset is in
-- WORKER_FULL_TABLES and api_app holds table-wide privileges on it, and shop_media_asset is one of
-- the Shop commerce tables granted to shop_app as a whole. The new column is covered by the grants
-- the tables already have. Both tables are small and the column is empty on every existing row, so
-- the check is validated in the same migration and no online step is needed.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "media_asset" ADD COLUMN IF NOT EXISTS "dominant_hex" text;
--> statement-breakpoint
ALTER TABLE "media_asset" DROP CONSTRAINT IF EXISTS "media_asset_dominant_hex_check";
--> statement-breakpoint
ALTER TABLE "media_asset" ADD CONSTRAINT "media_asset_dominant_hex_check"
  CHECK ("dominant_hex" IS NULL OR "dominant_hex" ~ '^#[0-9a-f]{6}$') NOT VALID;
--> statement-breakpoint
ALTER TABLE "media_asset" VALIDATE CONSTRAINT "media_asset_dominant_hex_check";
--> statement-breakpoint
ALTER TABLE "shop_media_asset" ADD COLUMN IF NOT EXISTS "dominant_hex" text;
--> statement-breakpoint
ALTER TABLE "shop_media_asset" DROP CONSTRAINT IF EXISTS "shop_media_asset_dominant_hex_check";
--> statement-breakpoint
ALTER TABLE "shop_media_asset" ADD CONSTRAINT "shop_media_asset_dominant_hex_check"
  CHECK ("dominant_hex" IS NULL OR "dominant_hex" ~ '^#[0-9a-f]{6}$') NOT VALID;
--> statement-breakpoint
ALTER TABLE "shop_media_asset" VALIDATE CONSTRAINT "shop_media_asset_dominant_hex_check";
