-- Rollback for 0427_lax_auctions_use. Roll the release back first: a later release writes this
-- table on every LAX Auctions sign-in. Dropping it loses who joined or first signed in, and that
-- cannot be rebuilt (no log keeps it), so this stops by design while any row exists. The production
-- rollback plan is to roll back the image and keep the schema: the previous release neither reads
-- nor writes the table.
-- Safe when 0427 never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
  IF to_regclass('public.lax_auctions_use') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "lax_auctions_use") THEN
      RAISE EXCEPTION 'lax_auctions_use holds records that cannot be rebuilt; keep 0427';
    END IF;
    DROP TABLE "lax_auctions_use";
  END IF;
END $$;

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815134400000;

COMMIT;
