-- Time-range indexes for the Bid admin home (GET /admin/home/metrics). The home asks, per London day,
-- how many bids were placed, how many registrations were asked for and how much was invoiced. None
-- of those columns is indexed, so each question reads the whole table: bid and sale_registration
-- grow with every sale. The invoice index is partial on the same predicate as the due-date index,
-- as the home never counts a voided invoice. Additive; nothing is dropped or rewritten.
--
-- Building them. The migration runner is transactional, so these are plain CREATE INDEX. On deploy
-- the migrate job builds them first with CREATE INDEX CONCURRENTLY from
-- drizzle/online/0442_home_metrics_indexes.sql (see docs/runbooks/online-index-builds.md); this
-- migration then finds them and does nothing. Each DO block refuses an INVALID index left by a
-- failed concurrent build (IF NOT EXISTS would otherwise keep it, and nothing would use it): drop it
-- and build again. lock_timeout stops the build queueing every writer behind a long transaction.
-- Grants are unchanged (indexes need none).
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
     WHERE c.oid = to_regclass('public.bid_created_at_idx')
       AND NOT i.indisvalid
  ) THEN
    RAISE EXCEPTION 'bid_created_at_idx exists but is INVALID (a failed concurrent build); drop it and build it again'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
END
$$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bid_created_at_idx"
  ON "bid" ("created_at");
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
     WHERE c.oid = to_regclass('public.sale_registration_requested_at_idx')
       AND NOT i.indisvalid
  ) THEN
    RAISE EXCEPTION 'sale_registration_requested_at_idx exists but is INVALID (a failed concurrent build); drop it and build it again'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
END
$$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sale_registration_requested_at_idx"
  ON "sale_registration" ("requested_at");
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
     WHERE c.oid = to_regclass('public.bid_invoice_raised_at_idx')
       AND NOT i.indisvalid
  ) THEN
    RAISE EXCEPTION 'bid_invoice_raised_at_idx exists but is INVALID (a failed concurrent build); drop it and build it again'
      USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
END
$$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bid_invoice_raised_at_idx"
  ON "bid_invoice" ("raised_at")
  WHERE "voided_at" IS NULL;
