-- The page of a sale on the LAX Auctions White Label, entered by staff, so public buttons open the
-- sale itself instead of the White Label home. ATG's API gives no sale or lot address, so the
-- address is kept here.
-- Additive and metadata-only: a nullable column with no default, so Postgres rewrites nothing and
-- the running release, which neither reads nor writes it, is unaffected.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "public_sale_url" text;
