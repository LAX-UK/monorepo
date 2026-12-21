-- The department a staff member works in (a specialist's own department), shown on the Bid admin
-- home. Additive: one nullable column with no default, so the running release (which neither reads
-- nor writes it) is unaffected and no existing row changes. The value is a slug from the
-- department registry, checked by the API, not here, so the registry can grow without a migration.
-- The column sits on a table both application roles already have grants on; no grant changes.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "bid_user_profile"
  ADD COLUMN IF NOT EXISTS "staff_department" text;
