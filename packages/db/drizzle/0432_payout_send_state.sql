-- What sending a payout through Stripe needs to remember (one transfer per sale line).
--
-- payout.send_requested_at: when staff last pressed pay (or retry) and the payout went to `sending`.
-- A sweeper reads it to find a send that stopped. It is kept when the payout leaves `sending`: a
-- payout that carries it went through the per-line send.
--
-- payout.send_requeued_at / send_requeue_count: when the sweep last queued a stalled send again and
-- how many times, so it can wait longer each time and never stop. payout.send_needs_attention_at:
-- when a transfer had been unknown for a day. Both are reset when the payout enters `sending` again.
-- They are columns of their own so a note about the send can never overwrite what a payout's
-- failure reason says about a transfer.
--
-- payout_disbursement.stripe_confirmed_at: when Stripe's `transfer.created` event confirmed this
-- transfer. A payout moves from `in_transit` to `paid` only when every one of its Stripe transfers
-- is confirmed. `confirmed_at` is a staff confirmation of a legacy row and is tied to a person, so
-- Stripe's confirmation needs a column of its own.
--
-- payout_disbursement_extra_live_uidx: a payout has at most one Stripe transfer that is not tied to
-- a sale line (the approved extra payments) that exists, is being created or may exist. The
-- existing per-line index cannot see it because its line is empty.
--
-- Roles (db:roles): api_app may update stripe_confirmed_at with the other columns Stripe's answer
-- changes; no role gains anything else. The tables are small, so no online index step is needed.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "payout" ADD COLUMN IF NOT EXISTS "send_requested_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "payout" ADD COLUMN IF NOT EXISTS "send_requeued_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "payout" ADD COLUMN IF NOT EXISTS "send_requeue_count" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "payout" ADD COLUMN IF NOT EXISTS "send_needs_attention_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "payout_disbursement" ADD COLUMN IF NOT EXISTS "stripe_confirmed_at" timestamp with time zone;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_disbursement_extra_live_uidx"
  ON "payout_disbursement" ("payout_id")
  WHERE "method" = 'stripe' AND "line_id" IS NULL AND NOT "legacy"
    AND "status" IN ('pending', 'created', 'outcome_unknown');
