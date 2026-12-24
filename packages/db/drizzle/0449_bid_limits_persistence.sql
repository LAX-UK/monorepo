-- Storage for the bid limits design (docs/design/bid-limits.md), with no behaviour change: nothing
-- reads or writes any of it until the releases that follow.
--
--  * `sale.bid_ceiling` and `lot.bid_ceiling`: an optional per-sale and per-lot ceiling on the amount
--    a bid or maximum may commit to. Null means "use the next level up" (lot, then sale, then the
--    platform default). The database holds the one rule that never changes: a ceiling is above zero
--    and never above the technical maximum of 1,000,000,000.00. That an override may only raise the
--    ceiling it replaces is enforced where it is set, not here.
--  * `bid_bidding_setting`: platform bidding settings as key and value, seeded with the platform
--    default ceiling, `bid_ceiling_default = 100000000.00`.
--  * `bid_large_confirmation_use`: one row per large-bid confirmation token that has been used. The
--    primary key makes a token single-use under concurrency. Rows are purged after 30 days.
--  * `absentee_bid.large_confirmed_at`: when the bidder confirmed a large maximum at booking, so
--    replay never asks again.
--
-- Roles (db:roles): bid_bidding_setting is read by api_app (read and update) and worker_app (read);
-- bid_large_confirmation_use is written by api_app (insert and read, never changed) and read and
-- purged by worker_app. The new columns sit on tables whose grants are unchanged.
-- Additive: new nullable columns with no default and two new tables, so no existing row is rewritten
-- and the running release is unaffected. The only data written is the one seeded setting.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "sale" ADD COLUMN IF NOT EXISTS "bid_ceiling" numeric(18, 2);
--> statement-breakpoint
ALTER TABLE "lot" ADD COLUMN IF NOT EXISTS "bid_ceiling" numeric(18, 2);
--> statement-breakpoint
ALTER TABLE "absentee_bid" ADD COLUMN IF NOT EXISTS "large_confirmed_at" timestamp with time zone;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sale_bid_ceiling_range_check'
  ) THEN
    ALTER TABLE "sale" ADD CONSTRAINT "sale_bid_ceiling_range_check"
      CHECK ("bid_ceiling" IS NULL OR ("bid_ceiling" > 0 AND "bid_ceiling" <= 1000000000.00)) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'lot_bid_ceiling_range_check'
  ) THEN
    ALTER TABLE "lot" ADD CONSTRAINT "lot_bid_ceiling_range_check"
      CHECK ("bid_ceiling" IS NULL OR ("bid_ceiling" > 0 AND "bid_ceiling" <= 1000000000.00)) NOT VALID;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE "sale" VALIDATE CONSTRAINT "sale_bid_ceiling_range_check";
--> statement-breakpoint
ALTER TABLE "lot" VALIDATE CONSTRAINT "lot_bid_ceiling_range_check";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bid_bidding_setting" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_by" text,
  CONSTRAINT "bid_bidding_setting_updated_by_user_id_fk"
    FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE SET NULL
);
--> statement-breakpoint
INSERT INTO "bid_bidding_setting" ("key", "value")
VALUES ('bid_ceiling_default', '100000000.00')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bid_large_confirmation_use" (
  "token_id" text PRIMARY KEY NOT NULL,
  "used_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bid_large_confirmation_use_used_at_idx"
  ON "bid_large_confirmation_use" ("used_at");
