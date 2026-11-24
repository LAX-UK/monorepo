-- Proxy bidding tie-break: "the earlier maximum wins" needs the time a bidder's current maximum
-- was set. It was derived from the earliest bid row of the bidder on the lot, so raising a
-- maximum kept its old time and beat a rival who had set the same figure first.
-- Additive and metadata-only: a nullable column with no default, so Postgres rewrites nothing and
-- the running release, which neither reads nor writes it, is unaffected. Existing rows stay
-- null and keep the old derivation until their maximum is next changed; no backfill is done, so
-- there is no long-running update on the bid table.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "bid" ADD COLUMN IF NOT EXISTS "max_auto_bid_set_at" timestamp with time zone;
