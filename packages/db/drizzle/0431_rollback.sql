-- Rollback for 0431_payout_reversals_and_recoveries. Roll the release back first: a later release
-- records reversals and recoveries. This rollback stops by design while any exist, because
-- dropping them would lose what came back from sellers and why; the production rollback plan is
-- to roll back the image and keep the schema, which the previous release neither reads nor writes.
-- It also stops while a line is held for a recovery, as the narrower check would refuse the row.
-- Safe when 0431 never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
  IF to_regclass('public.payout_disbursement_reversal') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "payout_disbursement_reversal") THEN
      RAISE EXCEPTION 'transfer reversals are recorded and would be lost; keep 0431';
    END IF;
  END IF;
  IF to_regclass('public.payout_reversal_request') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "payout_reversal_request") THEN
      RAISE EXCEPTION 'requests to reverse transfers are recorded and would be lost; keep 0431';
    END IF;
  END IF;
  IF to_regclass('public.payout_recovery') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "payout_recovery") THEN
      RAISE EXCEPTION 'money received from sellers is recorded and would be lost; keep 0431';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'payout_line' AND column_name = 'held_cause'
  ) THEN
    IF EXISTS (SELECT 1 FROM "payout_line" WHERE "held_cause" = 'recovery') THEN
      RAISE EXCEPTION 'lines are held for a recovery and would be refused; keep 0431';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM "payout_line" WHERE "kind" = 'recovery') THEN
    RAISE EXCEPTION 'recovery lines are on payouts and would be refused; keep 0431';
  END IF;
END $$;

DROP TABLE IF EXISTS "payout_reversal_request";
DROP FUNCTION IF EXISTS "payout_reversal_request_final"();
DROP TABLE IF EXISTS "payout_recovery";
DROP TABLE IF EXISTS "payout_disbursement_reversal";

-- The held-line columns belong to 0426; where 0426 is already rolled back there is nothing to narrow.
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'payout_line' AND column_name = 'held_at'
  ) THEN
    ALTER TABLE "payout_line" DROP CONSTRAINT IF EXISTS "payout_line_location_ck";
    ALTER TABLE "payout_line" ADD CONSTRAINT "payout_line_location_ck" CHECK (("payout_id" IS NOT NULL AND "held_at" IS NULL AND "held_reason" IS NULL AND "held_cause" IS NULL AND "held_legal_entity_id" IS NULL) OR ("payout_id" IS NULL AND "held_at" IS NOT NULL AND "held_reason" IS NOT NULL AND "held_cause" IS NOT NULL AND "held_cause" IN ('dispute', 'refund', 'staff') AND "held_legal_entity_id" IS NOT NULL)) NOT VALID;
    ALTER TABLE "payout_line" VALIDATE CONSTRAINT "payout_line_location_ck";
  END IF;
END $$;

ALTER TABLE "payout_line" DROP CONSTRAINT IF EXISTS "payout_line_payment_required";
ALTER TABLE "payout_line" ADD CONSTRAINT "payout_line_payment_required" CHECK ("kind" = 'adjustment' OR "kind" IN ('refund', 'dispute', 'chargeback', 'reversal') OR "payment_id" IS NOT NULL OR "private_sale_deal_id" IS NOT NULL) NOT VALID;
ALTER TABLE "payout_line" VALIDATE CONSTRAINT "payout_line_payment_required";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815480000000;

COMMIT;
