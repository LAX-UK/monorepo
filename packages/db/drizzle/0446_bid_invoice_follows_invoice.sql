-- The invoice raised after a credit note: `follows_invoice_id` names the cancelled, credited Bid
-- invoice a re-invoiced sale replaces, so the audit trail, the books and the buyer's purchase page can
-- link the two. The credited invoice is never edited or reopened; the new one is a separate invoice
-- with its own reference.
--
-- Additive: one nullable column, so the running release (which neither reads nor writes it) is
-- unaffected, and no existing row changes. A partial unique index means one credited invoice has at
-- most one follow-up, which also makes a double submit of the staff action raise a single invoice.
-- A check refuses an invoice that follows itself.
--
-- Roles (db:roles): no new grant. The column sits on `bid_invoice`, whose existing table-level
-- grants to the API and worker roles are unchanged (the API raises the invoice; the worker only
-- reads it).
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "bid_invoice"
  ADD COLUMN IF NOT EXISTS "follows_invoice_id" uuid REFERENCES "bid_invoice"("id") ON DELETE RESTRICT;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bid_invoice_follows_not_self_check'
  ) THEN
    ALTER TABLE "bid_invoice"
      ADD CONSTRAINT "bid_invoice_follows_not_self_check"
      CHECK ("follows_invoice_id" IS NULL OR "follows_invoice_id" <> "id");
  END IF;
END
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bid_invoice_follows_invoice_uidx"
  ON "bid_invoice" ("follows_invoice_id")
  WHERE "follows_invoice_id" IS NOT NULL;
