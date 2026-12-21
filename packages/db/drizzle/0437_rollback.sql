-- Rollback for 0437_shop_refund_adjustment. Roll the release back first: a later release writes
-- refund adjustments and refunded amounts. This rollback stops by design while any adjustment
-- exists or any payout carries a refunded amount, because dropping them would lose what finance
-- reviewed and what came off an artist's payout; the production rollback plan is to roll back the
-- image and keep the schema, which the previous release neither reads nor writes.
-- Safe when 0437 never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
  IF to_regclass('public.shop_payout_refund_adjustment') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM "shop_payout_refund_adjustment") THEN
      RAISE EXCEPTION 'refund adjustments are recorded and would be lost; keep 0437';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'shop_payout_ledger'
       AND column_name = 'refunded_pence'
  ) THEN
    IF EXISTS (SELECT 1 FROM "shop_payout_ledger" WHERE "refunded_pence" <> 0) THEN
      RAISE EXCEPTION 'refunded amounts are recorded on payouts and would be lost; keep 0437';
    END IF;
  END IF;
END $$;

DROP TABLE IF EXISTS "shop_payout_refund_adjustment";
ALTER TABLE "shop_payout_ledger"
  DROP CONSTRAINT IF EXISTS "shop_payout_ledger_net_refunded_check",
  DROP COLUMN IF EXISTS "refunded_pence";
ALTER TABLE "shop_refund" DROP COLUMN IF EXISTS "purpose";
DROP TYPE IF EXISTS "shop_refund_adjustment_status";
DROP TYPE IF EXISTS "shop_refund_purpose";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815998400000;

COMMIT;
