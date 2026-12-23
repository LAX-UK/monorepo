-- A failed refund that staff closed as replaced now points at the refund that took its place.
-- Additive: one nullable column, so the running release (which neither reads nor writes it) is
-- unaffected. A partial unique index means one replacement refund closes at most one failed refund.
SET LOCAL lock_timeout = '30s';
--> statement-breakpoint
ALTER TABLE "shop_refund"
  ADD COLUMN IF NOT EXISTS "replaced_by_refund_id" uuid REFERENCES "shop_refund"("id") ON DELETE RESTRICT;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "shop_refund_replaced_by_uid"
  ON "shop_refund" ("replaced_by_refund_id")
  WHERE "replaced_by_refund_id" IS NOT NULL;
