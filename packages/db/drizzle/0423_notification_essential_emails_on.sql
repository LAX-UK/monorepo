-- The outbid and win emails stay on for everyone, as Settings already says ("Required while
-- you're bidding").
--
-- `notification_preference.outbid_email` defaulted to false, so a bidder who never saved a switch
-- (no row, or a row written by something else, such as a type unsubscribe link) got no outbid
-- email while Settings showed it on and locked. The column now defaults to true. Rows cannot be
-- told apart as "never changed" from "turned off": the settings page cannot turn these two off
-- (it holds them on in every save), so a false value only comes from the old default or an
-- unsubscribe link. Every row where either locked email is off is therefore switched on. Those
-- rows are kept in `drizzle.notification_essential_emails_before_0423` (out of the application
-- roles' reach) so the rollback can restore them exactly. Marketing and optional email switches
-- are not touched. Re-running changes nothing: only rows still off are written.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "notification_preference" ALTER COLUMN "outbid_email" SET DEFAULT true;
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
UPDATE "notification_preference"
  SET "outbid_email" = true, "won_email" = true
  WHERE "outbid_email" = false OR "won_email" = false;
