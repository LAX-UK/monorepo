-- What the ATG poll reads from the auction itself, stored in typed columns so staff screens can
-- show and filter by it. Every column is nullable with no default, so Postgres adds them as a
-- catalogue change without rewriting the table; null means "not read yet". No backfill: the next
-- poll fills published auctions within one tick. Re-running changes nothing.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "remote_checked_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "remote_published" boolean;
--> statement-breakpoint
ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "remote_approved" boolean;
--> statement-breakpoint
ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "remote_status_code" integer;
--> statement-breakpoint
ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "remote_missing_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "remote_starts_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "remote_ends_at" timestamp with time zone;
