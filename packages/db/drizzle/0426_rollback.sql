-- Rollback for 0426_payout_modes_schema. Roll the release back first: a later release writes the
-- new statuses, held lines, disbursements, approvals, preferences and statements. This rollback
-- stops by design while any of that exists, because removing it would lose what money did or was
-- approved to do. The production rollback plan is to roll back the image and keep the schema: the
-- previous release runs on the new schema, as it neither reads nor writes any of it.
--
-- Rows the backfill script classified (paid_method, legacy disbursements) are derived from the
-- payout and are dropped with their columns and table; running the script again recreates them.
-- Safe when 0426 never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'payout_line' AND column_name = 'held_at'
  ) THEN
    IF EXISTS (SELECT 1 FROM "payout_line" WHERE "payout_id" IS NULL) THEN
      RAISE EXCEPTION 'lines are held for the next payout and would lose their place; keep 0426';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM "payout" WHERE "status" IN ('sending', 'void')) THEN
    RAISE EXCEPTION 'payouts are sending or void and their status would be refused; keep 0426';
  END IF;
  IF to_regclass('public.payout_disbursement') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "payout_disbursement" WHERE NOT "legacy") THEN
      RAISE EXCEPTION 'payout money movements are recorded and would be lost; keep 0426';
    END IF;
  END IF;
  IF to_regclass('public.payout_approval') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "payout_approval") THEN
      RAISE EXCEPTION 'payout approvals are recorded and would be lost; keep 0426';
    END IF;
  END IF;
  IF to_regclass('public.payout_seller_preference') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "payout_seller_preference") THEN
      RAISE EXCEPTION 'seller payout preferences are recorded and would be lost; keep 0426';
    END IF;
  END IF;
  IF to_regclass('public.payout_statement') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "payout_statement") THEN
      RAISE EXCEPTION 'issued statements are recorded and would be lost; keep 0426';
    END IF;
  END IF;
  -- The defaults added here are removed with their keys; a setting staff changed, or a hold,
  -- start or account that was set, is not.
  IF EXISTS (
    SELECT 1 FROM "bid_finance_setting"
     WHERE "key" <> 'commission_vat_treatment'
       AND ("updated_by" IS NOT NULL
            OR "key" LIKE 'payout\_hold\_days\_%'
            OR "key" IN ('payout_settlement_start', 'payout_paid_from_accounts'))
  ) THEN
    RAISE EXCEPTION 'payout settings were set by staff and would be lost; keep 0426';
  END IF;
END $$;

DROP TABLE IF EXISTS "payout_statement";
DROP FUNCTION IF EXISTS "payout_statement_immutable"();
DROP INDEX IF EXISTS "payout_id_legal_entity_uidx";
DROP TABLE IF EXISTS "payout_approval";
DROP TABLE IF EXISTS "payout_seller_preference";
DROP TABLE IF EXISTS "payout_disbursement";

ALTER TABLE "payout_line" DROP CONSTRAINT IF EXISTS "payout_line_location_ck";
ALTER TABLE "payout_line" DROP CONSTRAINT IF EXISTS "payout_line_clearing_dates_ck";
ALTER TABLE "payout_line" DROP CONSTRAINT IF EXISTS "payout_line_held_legal_entity_id_legal_entity_id_fk";
DROP INDEX IF EXISTS "payout_line_held_payment_kind_uidx";
DROP INDEX IF EXISTS "payout_line_held_source_event_uidx";
ALTER TABLE "payout_line" DROP COLUMN IF EXISTS "held_legal_entity_id";
ALTER TABLE "payout_line" DROP COLUMN IF EXISTS "held_cause";
ALTER TABLE "payout_line" DROP COLUMN IF EXISTS "held_reason";
ALTER TABLE "payout_line" DROP COLUMN IF EXISTS "held_at";
ALTER TABLE "payout_line" DROP COLUMN IF EXISTS "pay_by";
ALTER TABLE "payout_line" DROP COLUMN IF EXISTS "cleared_on";
ALTER TABLE "payout_line" DROP COLUMN IF EXISTS "paid_on";
ALTER TABLE "payout_line" ALTER COLUMN "payout_id" SET NOT NULL;

ALTER TABLE "payout" DROP CONSTRAINT IF EXISTS "payout_paid_method_check";
ALTER TABLE "payout" DROP COLUMN IF EXISTS "paid_method";
ALTER TABLE "payout" DROP COLUMN IF EXISTS "closed_note";
ALTER TABLE "payout" DROP CONSTRAINT IF EXISTS "payout_status_check";
ALTER TABLE "payout" ADD CONSTRAINT "payout_status_check" CHECK ("payout"."status" IN ('scheduled', 'in_transit', 'paid', 'failed', 'reversed', 'clawback_pending', 'transfer_blocked')) NOT VALID;
ALTER TABLE "payout" VALIDATE CONSTRAINT "payout_status_check";

ALTER TABLE "bid_finance_setting" DROP CONSTRAINT IF EXISTS "bid_finance_setting_key_ck";
ALTER TABLE "bid_finance_setting" DROP CONSTRAINT IF EXISTS "bid_finance_setting_value_ck";
DELETE FROM "bid_finance_setting" WHERE "key" <> 'commission_vat_treatment';
ALTER TABLE "bid_finance_setting" ADD CONSTRAINT "bid_finance_setting_value_ck" CHECK (
  "key" <> 'commission_vat_treatment' OR "value" IN ('standard', 'not_registered')
);
ALTER TABLE "bid_finance_setting" ADD CONSTRAINT "bid_finance_setting_key_ck" CHECK ("key" IN ('commission_vat_treatment'));

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815048000000;

COMMIT;
