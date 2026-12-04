-- Rollback for 0424_sale_paddle_ledger. Roll the release back first: it writes the ledger with
-- every paddle it assigns. The ledger is the only record of numbers that were given up, and the
-- column is the only record of registrations made automatically, so this schema rollback stops by
-- design once a number has been released or an automatic registration exists: a released number
-- would become free to reuse, and an automatic registration would lose how it came about.
--
-- The production rollback plan is therefore to roll back the image and keep the schema. The
-- previous release runs fine on the new schema (it neither reads nor writes the ledger or the
-- origin column), and when the new image returns its allocator reconciles any drift the old
-- release left between registrations and the ledger. Run this file only on a database that has
-- never released a number, for instance a test database. Paddles that registrations still hold
-- are copied back into the ledger when 0424 is applied again. Safe when 0424 never ran. Also
-- removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
  IF to_regclass('public.sale_paddle') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "sale_paddle" WHERE "released_at" IS NOT NULL) THEN
      RAISE EXCEPTION 'released paddle numbers are recorded and would become reusable; keep 0424';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'sale_registration' AND column_name = 'origin'
  ) THEN
    IF EXISTS (SELECT 1 FROM "sale_registration" WHERE "origin" = 'automatic') THEN
      RAISE EXCEPTION 'automatic registrations exist and would lose their origin; keep 0424';
    END IF;
  END IF;
END $$;

DROP TABLE IF EXISTS "sale_paddle";
ALTER TABLE "sale_registration" DROP CONSTRAINT IF EXISTS "sale_registration_paddle_number_range_check";
ALTER TABLE "sale_registration" DROP CONSTRAINT IF EXISTS "sale_registration_origin_check";
ALTER TABLE "sale_registration" DROP COLUMN IF EXISTS "origin";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814875200000;

COMMIT;
