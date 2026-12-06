-- Rollback for 0428_payout_bill_dates. Roll the release back first: a later release dates each new
-- bill by frozen_at and gives a re-billed payout a higher bill_version. Dropping the columns would
-- change what a payout's bill rebuilds to, so this stops by design while any payout has a version
-- above 1 or was billed by its freeze day. The production rollback plan is to roll back the image
-- and keep the schema: the previous release neither reads nor writes the columns.
-- Safe when 0428 never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'payout' AND column_name = 'bill_version'
  ) THEN
    -- A payout the migration itself marked (open, no bill yet) has no freeze moment; only one that
    -- was frozen under the new dating, or billed again, would be rebuilt differently.
    IF EXISTS (
      SELECT 1 FROM "payout"
       WHERE "bill_version" > 1 OR (NOT "bill_at_creation" AND "frozen_at" IS NOT NULL)
    ) THEN
      RAISE EXCEPTION 'payouts are billed by a later version or their freeze day; keep 0428';
    END IF;
  END IF;
END $$;

ALTER TABLE "payout" DROP CONSTRAINT IF EXISTS "payout_frozen_at_check";
ALTER TABLE "payout" DROP CONSTRAINT IF EXISTS "payout_bill_version_check";
ALTER TABLE "payout" DROP COLUMN IF EXISTS "bill_version";
ALTER TABLE "payout" DROP COLUMN IF EXISTS "bill_at_creation";
ALTER TABLE "payout" DROP COLUMN IF EXISTS "frozen_at";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815220800000;

COMMIT;
