-- The outbid and win emails stay on for everyone, as Settings already says ("Required while
-- you're bidding"). They are service messages about a bid or a payment, not optional mail.
--
-- `notification_preference.outbid_email` defaulted to false, so a bidder who never saved a switch
-- got no outbid email while Settings showed it on and locked. The column now defaults to true.
-- Rows that hold either locked email off are deliberately switched on: that includes rows saved
-- off before the settings page held these two on, and rows an unsubscribe link switched off, since
-- an unsubscribe link no longer applies to them. Only these two columns are touched; marketing and
-- optional switches are not.
--
-- The rows are first saved in `drizzle.notification_essential_emails_before_0423` (out of the
-- application roles' reach) so the rollback can restore them exactly, and the update touches only
-- those saved rows. The statements run cheapest first and the default change, the only one that
-- takes an ACCESS EXCLUSIVE lock on the table, runs last. Re-running changes nothing.
--
-- The saved table holds user ids. It is temporary: a follow-up migration drops it after a soak
-- period, once the rollback window has passed.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "drizzle"."notification_essential_emails_before_0423" (
  "user_id" text PRIMARY KEY NOT NULL,
  "outbid_email" boolean NOT NULL,
  "won_email" boolean NOT NULL
);
--> statement-breakpoint
INSERT INTO "drizzle"."notification_essential_emails_before_0423" ("user_id", "outbid_email", "won_email")
SELECT "user_id", "outbid_email", "won_email"
  FROM "notification_preference"
  WHERE "outbid_email" = false OR "won_email" = false
ON CONFLICT ("user_id") DO NOTHING;
--> statement-breakpoint
UPDATE "notification_preference" AS p
  SET "outbid_email" = true, "won_email" = true
  FROM "drizzle"."notification_essential_emails_before_0423" AS b
  WHERE b."user_id" = p."user_id" AND (p."outbid_email" = false OR p."won_email" = false);
--> statement-breakpoint
ALTER TABLE "notification_preference" ALTER COLUMN "outbid_email" SET DEFAULT true;
