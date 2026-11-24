-- Rollback for 0413_shop_gallery_sale. Roll back the application release first: the previous
-- release neither reads nor writes shop_gallery_sale and never records a gallery order.
--
-- Refused while any gallery sale is recorded: the payment method and terminal or transfer
-- reference live only in shop_gallery_sale, and finance reconciles card terminal statements
-- against them. Export them first (select * from shop_gallery_sale), then delete the rows by hand
-- if the rollback must go ahead. The orders themselves stay: they are paid shop orders with their
-- invoices, and an older shop-api reads them as any other order.
--
-- 'gallery' stays on shop_sales_channel: PostgreSQL cannot drop an enum label (as 0245), and the
-- gallery orders keep it.
BEGIN;

SET LOCAL lock_timeout = '30s';
-- Dynamic SQL, so a second run (the table already dropped) plans nothing against it.
DO $$
DECLARE
  has_rows boolean := false;
BEGIN
  IF to_regclass('public.shop_gallery_sale') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM "shop_gallery_sale")' INTO has_rows;
  END IF;
  IF has_rows THEN
    RAISE EXCEPTION 'shop_gallery_sale has rows: export them before rolling back 0413';
  END IF;
END $$;
DROP TABLE IF EXISTS "shop_gallery_sale";
ALTER TABLE "shop_original_sale" DROP CONSTRAINT IF EXISTS "shop_original_sale_sales_channel_not_gallery";
ALTER TABLE "shop_artwork" DROP CONSTRAINT IF EXISTS "shop_artwork_sales_channel_not_gallery";
DROP TYPE IF EXISTS "public"."shop_gallery_payment_method";
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813924800000;

COMMIT;
