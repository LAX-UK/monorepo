-- A seller has one open payout: no two payouts for one seller are scheduled at once.
--
-- The index makes a second open payout impossible, so a run, a refund line and a dispute line that
-- race to open one cannot leave a seller with two. Application code serialises them first (the
-- payout slot lock), so a unique violation is a last line of defence, not the way a race is settled.
--
-- Created only where no seller has more than one open payout today. Where some do (payouts made by
-- earlier releases, one per run), nothing is created and nothing fails: the reviewed backfill
-- (`db:backfill-payout-modes --apply`) combines them and builds the same index once it can. The
-- code is correct with or without the index; with it, the database refuses what the code already
-- never does. The previous release opens a payout per run, so while it still runs beside this
-- one a seller with an open payout can have a run refused by the index; roll the release forward
-- or run the backfill's combine step with the settlement jobs switched off.
--
-- The index is on a small, low-write table, so it is built here rather than through the online
-- index step.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "payout" WHERE "status" = 'scheduled'
     GROUP BY "legal_entity_id" HAVING count(*) > 1
  ) THEN
    RAISE NOTICE 'payout_one_open_per_seller_uidx not created: some sellers have several open payouts; the backfill combines them and builds it';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS "payout_one_open_per_seller_uidx"
      ON "payout" ("legal_entity_id") WHERE "status" = 'scheduled';
  END IF;
END $$;
