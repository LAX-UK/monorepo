-- A queued refund is keyed by its payment AND its Stripe refund, so two refunds of one payment
-- never share a row: a finance flag for one can no longer overwrite, or hide behind, the retry or
-- the settled row of another. A refund with no Stripe refund id (Stripe could not name it) keeps
-- one row per payment, as before.
-- Expand only. The old one-row-per-payment key stays, so the running release (whose
-- ON CONFLICT (payment_id) needs it) keeps working through the deploy and after an application
-- rollback; only the two new partial unique indexes are added. Every existing row already
-- satisfies both, because the old key allowed at most one row per payment. The old key is dropped
-- by a later migration, once this release is live everywhere. Until then a second queued refund
-- of one payment is refused by the old key.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payment_refund_reconcile_payment_refund_uidx" ON "payment_refund_reconcile" USING btree ("payment_id","stripe_refund_id") WHERE "stripe_refund_id" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payment_refund_reconcile_payment_no_refund_uidx" ON "payment_refund_reconcile" USING btree ("payment_id") WHERE "stripe_refund_id" IS NULL;
