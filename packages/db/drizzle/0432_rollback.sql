-- Rollback for 0432_payout_send_state. Roll the release back first: a later release records when
-- Stripe confirmed each transfer and when a send was requested. This rollback stops by design while
-- any payout is `sending` (its send would lose its clock) or any transfer is confirmed by Stripe's
-- event (dropping the column would make a confirmed payout look unconfirmed); the production rollback
-- plan is to roll back the image and keep the schema, which the previous release neither reads nor
-- writes. Safe when 0432 never ran. Also removes this migration's ledger row so a later deploy
-- reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'payout' AND column_name = 'send_requested_at'
  ) THEN
    IF EXISTS (SELECT 1 FROM "payout" WHERE "status" = 'sending') THEN
      RAISE EXCEPTION 'payouts are being sent and would lose their clock; keep 0432';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'payout_disbursement'
       AND column_name = 'stripe_confirmed_at'
  ) THEN
    IF EXISTS (SELECT 1 FROM "payout_disbursement" WHERE "stripe_confirmed_at" IS NOT NULL) THEN
      RAISE EXCEPTION 'transfers confirmed by Stripe are recorded and would be lost; keep 0432';
    END IF;
  END IF;
END $$;

DROP INDEX IF EXISTS "payout_disbursement_extra_live_uidx";
ALTER TABLE IF EXISTS "payout_disbursement" DROP COLUMN IF EXISTS "stripe_confirmed_at";
ALTER TABLE IF EXISTS "payout" DROP COLUMN IF EXISTS "send_needs_attention_at";
ALTER TABLE IF EXISTS "payout" DROP COLUMN IF EXISTS "send_requeue_count";
ALTER TABLE IF EXISTS "payout" DROP COLUMN IF EXISTS "send_requeued_at";
ALTER TABLE IF EXISTS "payout" DROP COLUMN IF EXISTS "send_requested_at";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815566400000;

COMMIT;
