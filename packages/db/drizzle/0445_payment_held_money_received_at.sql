-- When money was first applied to a payment held for our own checks (requires_manual_review): a
-- succeeded PaymentIntent moved to review may carry no charge id, and a bank transfer may be
-- recorded only as a figure, so "money received" cannot be read from the charge id alone. This
-- marker is written whenever money is applied to a held row and is read, with the charge id and the
-- transfer figure, by the buyer default so a payment that holds money is never cancelled as unpaid.
--
-- Roles (db:roles): no new grant. The column sits on `payment`, whose existing table-level grants to
-- the API and worker roles are unchanged. Additive: one nullable column with no default, so the
-- running release (which neither reads nor writes it) is unaffected and no existing row changes.
-- There is no backfill: a row held before this release is guarded by the live Stripe check made
-- before a held payment is cancelled.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "payment" ADD COLUMN IF NOT EXISTS "held_money_received_at" timestamp with time zone;
