-- The page of a sale on the LAX Auctions White Label, entered by staff, so public buttons open
-- the sale itself instead of the White Label home (ATG's API returns no sale address).
-- Additive and idempotent: a nullable column with no default, so Postgres rewrites nothing. The
-- same column exists on production already (release migration 0136, same SQL), where this adds
-- nothing.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "white_label_url" text;
