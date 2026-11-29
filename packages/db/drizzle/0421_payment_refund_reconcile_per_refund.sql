-- A queued refund is keyed by its payment AND its Stripe refund, so two refunds of one payment
-- never share a row: a finance flag for one can no longer overwrite, or hide behind, the retry or
-- the settled row of another. A refund with no Stripe refund id (Stripe could not name it) keeps
-- one row per payment, as before. Every existing row already satisfies both indexes, because the
-- old key allowed at most one row per payment.
ALTER TABLE "payment_refund_reconcile" DROP CONSTRAINT IF EXISTS "payment_refund_reconcile_payment_id_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payment_refund_reconcile_payment_refund_uidx" ON "payment_refund_reconcile" USING btree ("payment_id","stripe_refund_id") WHERE "stripe_refund_id" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payment_refund_reconcile_payment_no_refund_uidx" ON "payment_refund_reconcile" USING btree ("payment_id") WHERE "stripe_refund_id" IS NULL;
