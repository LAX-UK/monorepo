-- Rollback for 0434_media_dominant_colour. Roll the release back first: a later release writes the
-- colour when a picture is uploaded. The column is only a hint for a loading plate and can always
-- be read from the picture again, so dropping it loses nothing that cannot be rebuilt; the
-- production rollback plan is still to roll back the image and keep the schema, which the previous
-- release neither reads nor writes.
-- Safe when 0434 never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE IF EXISTS "shop_media_asset" DROP CONSTRAINT IF EXISTS "shop_media_asset_dominant_hex_check";
ALTER TABLE IF EXISTS "shop_media_asset" DROP COLUMN IF EXISTS "dominant_hex";
ALTER TABLE IF EXISTS "media_asset" DROP CONSTRAINT IF EXISTS "media_asset_dominant_hex_check";
ALTER TABLE IF EXISTS "media_asset" DROP COLUMN IF EXISTS "dominant_hex";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815739200000;

COMMIT;
