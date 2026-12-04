-- Rollback for 0423_notification_essential_emails_on. Roll back the release first, then this.
--
-- Restores the old default (outbid email off) and gives every row the outbid and win email values
-- it held before the migration (kept in drizzle.notification_essential_emails_before_0423),
-- unless the row has changed since: only rows that still hold the migration's values are put
-- back. Drops the kept values and removes this migration's ledger row so a later deploy
-- reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "notification_preference" ALTER COLUMN "outbid_email" SET DEFAULT false;

-- Skipped when the kept values are not there (the migration never ran).
DO $$
BEGIN
  IF to_regclass('drizzle.notification_essential_emails_before_0423') IS NOT NULL THEN
    UPDATE "notification_preference" AS p
      SET "outbid_email" = b."outbid_email", "won_email" = b."won_email"
      FROM "drizzle"."notification_essential_emails_before_0423" AS b
      WHERE b."user_id" = p."user_id" AND p."outbid_email" = true AND p."won_email" = true;
  END IF;
END $$;

DROP TABLE IF EXISTS "drizzle"."notification_essential_emails_before_0423";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1814788800000;

COMMIT;
