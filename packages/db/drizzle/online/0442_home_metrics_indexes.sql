CREATE INDEX CONCURRENTLY IF NOT EXISTS "bid_created_at_idx"
  ON "bid" ("created_at");
--> statement-breakpoint
CREATE INDEX CONCURRENTLY IF NOT EXISTS "sale_registration_requested_at_idx"
  ON "sale_registration" ("requested_at");
--> statement-breakpoint
CREATE INDEX CONCURRENTLY IF NOT EXISTS "bid_invoice_raised_at_idx"
  ON "bid_invoice" ("raised_at")
  WHERE "voided_at" IS NULL;
