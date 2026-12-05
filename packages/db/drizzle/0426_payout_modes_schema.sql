-- Schema for seller payouts that are paid with Stripe, automatically by choice, or by hand.
--
-- Additive. The previous release neither reads nor writes any new table or column, and every
-- change to an existing one is written so the writes it still makes stay valid:
--   * payout.status accepts two more values ("sending", "void"); nothing the previous release writes
--     is refused. Neither value is written until a later release ships.
--   * payout.paid_method is nullable and is checked by value only. The previous release marks a
--     payout paid without setting it, and reverses a paid payout; both keep working.
--   * payout_line.payout_id becomes nullable so a line can be held for the seller's next payout.
--     The previous release always sets it, and a line with no payout is invisible to it.
--   * bid_finance_setting accepts more keys; the previous release reads only the keys it knows.
--
-- A held line keeps its payout_line row: payout_id is NULL and held_at, held_reason, held_cause and
-- held_legal_entity_id are set. A line is on a payout or held, never both and never neither. The
-- unique indexes that include payout_id cannot see held rows (NULLs never collide), so held rows
-- get their own partial unique indexes keyed by seller. The source-event index is NULLS NOT
-- DISTINCT (Postgres 16, which test and production run), so a held line with no payment is kept to
-- one per event too; the payment index needs no such rule because it only covers lines with a
-- payment.
--
-- Existing rows are left as they are and satisfy every new check: new columns are NULL or constant
-- defaults. Classifying existing payouts (paid_method, one legacy disbursement per transferred
-- payout) is done by the reviewed backfill script, not here.
--
-- Settings: the keys below are added with their defaults. The clearing holds, the settlement start
-- and the accounts sellers may be paid from have no row, which reads as "not set".
--
-- Statements: every issued statement is its own numbered, immutable document kept in private
-- storage under a key (never a URL). A change creates a new document that names the one it
-- relates to. Statements are readable only through the API (the seller's own and staff).
--
-- Roles (db:roles): api_app adds, reads and updates the new records and never deletes one;
-- statements are insert and select only. worker_app reads them. No other role has access.
--
-- The indexes are on small, low-write finance tables, so they are built here rather than through
-- the online index step.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "payout" ADD COLUMN IF NOT EXISTS "paid_method" text;
--> statement-breakpoint
ALTER TABLE "payout" ADD COLUMN IF NOT EXISTS "closed_note" text;
--> statement-breakpoint
ALTER TABLE "payout" DROP CONSTRAINT IF EXISTS "payout_status_check";
--> statement-breakpoint
ALTER TABLE "payout" ADD CONSTRAINT "payout_status_check" CHECK ("payout"."status" IN ('scheduled', 'sending', 'in_transit', 'paid', 'failed', 'reversed', 'clawback_pending', 'transfer_blocked', 'void')) NOT VALID;
--> statement-breakpoint
ALTER TABLE "payout" VALIDATE CONSTRAINT "payout_status_check";
--> statement-breakpoint
ALTER TABLE "payout" DROP CONSTRAINT IF EXISTS "payout_paid_method_check";
--> statement-breakpoint
ALTER TABLE "payout" ADD CONSTRAINT "payout_paid_method_check" CHECK ("paid_method" IS NULL OR ("paid_method" IN ('stripe', 'outside_stripe', 'none') AND "status" IN ('paid', 'reversed'))) NOT VALID;
--> statement-breakpoint
ALTER TABLE "payout" VALIDATE CONSTRAINT "payout_paid_method_check";
--> statement-breakpoint
ALTER TABLE "payout_line" ALTER COLUMN "payout_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "payout_line" ADD COLUMN IF NOT EXISTS "paid_on" date;
--> statement-breakpoint
ALTER TABLE "payout_line" ADD COLUMN IF NOT EXISTS "cleared_on" date;
--> statement-breakpoint
ALTER TABLE "payout_line" ADD COLUMN IF NOT EXISTS "pay_by" date;
--> statement-breakpoint
ALTER TABLE "payout_line" ADD COLUMN IF NOT EXISTS "held_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "payout_line" ADD COLUMN IF NOT EXISTS "held_reason" text;
--> statement-breakpoint
ALTER TABLE "payout_line" ADD COLUMN IF NOT EXISTS "held_cause" text;
--> statement-breakpoint
ALTER TABLE "payout_line" ADD COLUMN IF NOT EXISTS "held_legal_entity_id" uuid;
--> statement-breakpoint
ALTER TABLE "payout_line" DROP CONSTRAINT IF EXISTS "payout_line_held_legal_entity_id_legal_entity_id_fk";
--> statement-breakpoint
ALTER TABLE "payout_line" ADD CONSTRAINT "payout_line_held_legal_entity_id_legal_entity_id_fk" FOREIGN KEY ("held_legal_entity_id") REFERENCES "public"."legal_entity"("id") ON DELETE restrict NOT VALID;
--> statement-breakpoint
ALTER TABLE "payout_line" VALIDATE CONSTRAINT "payout_line_held_legal_entity_id_legal_entity_id_fk";
--> statement-breakpoint
ALTER TABLE "payout_line" DROP CONSTRAINT IF EXISTS "payout_line_location_ck";
--> statement-breakpoint
ALTER TABLE "payout_line" ADD CONSTRAINT "payout_line_location_ck" CHECK (("payout_id" IS NOT NULL AND "held_at" IS NULL AND "held_reason" IS NULL AND "held_cause" IS NULL AND "held_legal_entity_id" IS NULL) OR ("payout_id" IS NULL AND "held_at" IS NOT NULL AND "held_reason" IS NOT NULL AND "held_cause" IS NOT NULL AND "held_cause" IN ('dispute', 'refund', 'staff') AND "held_legal_entity_id" IS NOT NULL)) NOT VALID;
--> statement-breakpoint
ALTER TABLE "payout_line" VALIDATE CONSTRAINT "payout_line_location_ck";
--> statement-breakpoint
ALTER TABLE "payout_line" DROP CONSTRAINT IF EXISTS "payout_line_clearing_dates_ck";
--> statement-breakpoint
ALTER TABLE "payout_line" ADD CONSTRAINT "payout_line_clearing_dates_ck" CHECK (("pay_by" IS NULL OR ("paid_on" IS NOT NULL AND "cleared_on" IS NOT NULL)) AND ("paid_on" IS NULL OR "cleared_on" IS NULL OR "cleared_on" >= "paid_on")) NOT VALID;
--> statement-breakpoint
ALTER TABLE "payout_line" VALIDATE CONSTRAINT "payout_line_clearing_dates_ck";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_line_held_payment_kind_uidx"
  ON "payout_line" ("held_legal_entity_id", "payment_id", "kind")
  WHERE "payout_id" IS NULL AND "payment_id" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_line_held_source_event_uidx"
  ON "payout_line" ("held_legal_entity_id", "payment_id", "kind", "source_event_id")
  NULLS NOT DISTINCT
  WHERE "payout_id" IS NULL AND "source_event_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payout_disbursement" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "payout_id" uuid NOT NULL,
  "method" text NOT NULL,
  "status" text NOT NULL,
  "line_id" uuid,
  "amount_minor" bigint NOT NULL,
  "currency" text DEFAULT 'GBP' NOT NULL,
  "attempt" integer DEFAULT 1 NOT NULL,
  "idempotency_key" text,
  "stripe_transfer_id" text,
  "source_charge_id" text,
  "reversed_amount_minor" bigint DEFAULT 0 NOT NULL,
  "failure_reason" text,
  "legacy" boolean DEFAULT false NOT NULL,
  "paid_on" date,
  "outside_method" text,
  "outside_method_other" text,
  "reference" text,
  "paid_from_account" text,
  "proof_object_key" text,
  "bank_details_checked" boolean DEFAULT false NOT NULL,
  "reason" text,
  "note" text,
  "recorded_by_user_id" text,
  "confirmed_at" timestamp with time zone,
  "confirmed_by_user_id" text,
  "voided_at" timestamp with time zone,
  "voided_by_user_id" text,
  "void_reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payout_disbursement_payout_id_payout_id_fk"
    FOREIGN KEY ("payout_id") REFERENCES "public"."payout"("id") ON DELETE restrict,
  CONSTRAINT "payout_disbursement_line_id_payout_line_id_fk"
    FOREIGN KEY ("line_id") REFERENCES "public"."payout_line"("id") ON DELETE restrict,
  CONSTRAINT "payout_disbursement_recorded_by_user_id_user_id_fk"
    FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_disbursement_confirmed_by_user_id_user_id_fk"
    FOREIGN KEY ("confirmed_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_disbursement_voided_by_user_id_user_id_fk"
    FOREIGN KEY ("voided_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_disbursement_method_check" CHECK ("method" IN ('stripe', 'outside_stripe')),
  CONSTRAINT "payout_disbursement_status_check"
    CHECK ("status" IN ('pending', 'created', 'failed', 'outcome_unknown')),
  CONSTRAINT "payout_disbursement_amount_check" CHECK ("amount_minor" >= 0),
  CONSTRAINT "payout_disbursement_currency_gbp" CHECK ("currency" = 'GBP'),
  CONSTRAINT "payout_disbursement_attempt_check" CHECK ("attempt" >= 1),
  CONSTRAINT "payout_disbursement_reversed_check"
    CHECK ("reversed_amount_minor" >= 0 AND "reversed_amount_minor" <= "amount_minor"),
  CONSTRAINT "payout_disbursement_stripe_fields_check" CHECK (
    "method" = 'stripe'
    OR ("stripe_transfer_id" IS NULL AND "source_charge_id" IS NULL AND "idempotency_key" IS NULL
        AND "line_id" IS NULL AND "reversed_amount_minor" = 0)
  ),
  CONSTRAINT "payout_disbursement_outside_fields_check" CHECK (
    "method" = 'outside_stripe'
    OR ("paid_on" IS NULL AND "outside_method" IS NULL AND "outside_method_other" IS NULL
        AND "reference" IS NULL AND "paid_from_account" IS NULL AND "proof_object_key" IS NULL
        AND "bank_details_checked" = false AND "reason" IS NULL
        AND "voided_at" IS NULL AND "voided_by_user_id" IS NULL AND "void_reason" IS NULL)
  ),
  -- A key into private storage, never an address or a path out of the folder.
  CONSTRAINT "payout_disbursement_proof_key_check" CHECK (
    "proof_object_key" IS NULL
    OR ("proof_object_key" ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$' AND "proof_object_key" !~ '\.\.')
  ),
  CONSTRAINT "payout_disbursement_outside_method_check" CHECK (
    "outside_method" IS NULL OR "outside_method" IN ('bank_transfer', 'cheque', 'other')
  ),
  -- A recorded hand payment names everything staff must give. COALESCE keeps a missing value from
  -- reading as "unknown", which a CHECK would let through.
  CONSTRAINT "payout_disbursement_outside_recorded_check" CHECK (
    "method" <> 'outside_stripe'
    OR "legacy"
    OR COALESCE(
      "status" = 'created'
      AND "paid_on" IS NOT NULL
      AND "outside_method" IS NOT NULL
      AND ("outside_method" <> 'other' OR char_length(btrim("outside_method_other")) BETWEEN 1 AND 60)
      AND char_length("reference") BETWEEN 3 AND 100
      AND "paid_from_account" IS NOT NULL
      AND "bank_details_checked"
      AND "recorded_by_user_id" IS NOT NULL
      AND ("note" IS NULL OR char_length("note") <= 500),
      false)
  ),
  CONSTRAINT "payout_disbursement_voided_check" CHECK (
    ("voided_at" IS NULL) = ("void_reason" IS NULL)
    AND ("voided_by_user_id" IS NULL OR "voided_at" IS NOT NULL)
  ),
  CONSTRAINT "payout_disbursement_confirmed_check" CHECK (
    ("confirmed_at" IS NULL) = ("confirmed_by_user_id" IS NULL)
  )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payout_disbursement_payout_idx" ON "payout_disbursement" ("payout_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_disbursement_transfer_uidx"
  ON "payout_disbursement" ("stripe_transfer_id") WHERE "stripe_transfer_id" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_disbursement_idempotency_uidx"
  ON "payout_disbursement" ("idempotency_key") WHERE "idempotency_key" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_disbursement_line_live_uidx"
  ON "payout_disbursement" ("line_id")
  WHERE "method" = 'stripe' AND "line_id" IS NOT NULL
    AND "status" IN ('pending', 'created', 'outcome_unknown');
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_disbursement_outside_live_uidx"
  ON "payout_disbursement" ("payout_id") WHERE "method" = 'outside_stripe' AND "voided_at" IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_disbursement_legacy_uidx"
  ON "payout_disbursement" ("payout_id") WHERE "legacy";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payout_approval" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "payout_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "method" text,
  "line_id" uuid,
  "approved_net_minor" bigint,
  "approved_line_ids" uuid[],
  "requested_by_user_id" text NOT NULL,
  "requested_at" timestamp with time zone DEFAULT now() NOT NULL,
  "approved_by_user_id" text,
  "approved_at" timestamp with time zone,
  "approved_on" date,
  "withdrawn_by_user_id" text,
  "withdrawn_at" timestamp with time zone,
  "withdrawn_reason" text,
  "consumed_at" timestamp with time zone,
  CONSTRAINT "payout_approval_payout_id_payout_id_fk"
    FOREIGN KEY ("payout_id") REFERENCES "public"."payout"("id") ON DELETE restrict,
  CONSTRAINT "payout_approval_line_id_payout_line_id_fk"
    FOREIGN KEY ("line_id") REFERENCES "public"."payout_line"("id") ON DELETE restrict,
  CONSTRAINT "payout_approval_requested_by_user_id_user_id_fk"
    FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_approval_approved_by_user_id_user_id_fk"
    FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_approval_withdrawn_by_user_id_user_id_fk"
    FOREIGN KEY ("withdrawn_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_approval_kind_check" CHECK ("kind" IN ('payment', 'adjustment')),
  CONSTRAINT "payout_approval_method_check" CHECK (
    ("kind" = 'payment' AND "method" IS NOT NULL AND "method" IN ('stripe', 'outside_stripe') AND "line_id" IS NULL
      AND "approved_net_minor" IS NOT NULL AND "approved_line_ids" IS NOT NULL)
    OR ("kind" = 'adjustment' AND "method" IS NULL AND "line_id" IS NOT NULL
      AND "approved_net_minor" IS NULL AND "approved_line_ids" IS NULL)
  ),
  CONSTRAINT "payout_approval_decision_check" CHECK (
    ("approved_by_user_id" IS NULL) = ("approved_at" IS NULL)
    AND ("approved_on" IS NULL) = ("approved_at" IS NULL)
    AND ("approved_by_user_id" IS NULL OR "approved_by_user_id" <> "requested_by_user_id")
  ),
  CONSTRAINT "payout_approval_withdrawn_check" CHECK (
    ("withdrawn_at" IS NULL) = ("withdrawn_by_user_id" IS NULL)
    AND ("withdrawn_at" IS NULL) = ("withdrawn_reason" IS NULL)
  ),
  CONSTRAINT "payout_approval_consumed_check" CHECK (
    "consumed_at" IS NULL OR ("approved_at" IS NOT NULL AND "withdrawn_at" IS NULL)
  )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payout_approval_payout_idx" ON "payout_approval" ("payout_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_approval_payment_open_uidx"
  ON "payout_approval" ("payout_id")
  WHERE "kind" = 'payment' AND "withdrawn_at" IS NULL AND "consumed_at" IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_approval_adjustment_open_uidx"
  ON "payout_approval" ("line_id") WHERE "kind" = 'adjustment' AND "withdrawn_at" IS NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payout_seller_preference" (
  "legal_entity_id" uuid PRIMARY KEY NOT NULL,
  "pay_method" text DEFAULT 'stripe' NOT NULL,
  "automatic" boolean DEFAULT false NOT NULL,
  "updated_by_user_id" text,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payout_seller_preference_legal_entity_id_legal_entity_id_fk"
    FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entity"("id") ON DELETE cascade,
  CONSTRAINT "payout_seller_preference_updated_by_user_id_user_id_fk"
    FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null,
  CONSTRAINT "payout_seller_preference_pay_method_check"
    CHECK ("pay_method" IN ('stripe', 'outside_stripe')),
  CONSTRAINT "payout_seller_preference_automatic_check"
    CHECK (NOT "automatic" OR "pay_method" = 'stripe')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_id_legal_entity_uidx" ON "payout" ("id", "legal_entity_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payout_statement" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "payout_id" uuid NOT NULL,
  "legal_entity_id" uuid NOT NULL,
  "statement_number" text NOT NULL,
  "storage_key" text NOT NULL,
  "relates_to_statement_id" uuid,
  "issued_at" timestamp with time zone DEFAULT now() NOT NULL,
  -- The seller on a statement is always the payout's own seller, and a statement relates only to
  -- another statement of the same payout. A wrong row could never be corrected (nothing is
  -- changed or removed), so the database refuses it.
  CONSTRAINT "payout_statement_payout_seller_fk"
    FOREIGN KEY ("payout_id", "legal_entity_id") REFERENCES "public"."payout"("id", "legal_entity_id") ON DELETE restrict,
  CONSTRAINT "payout_statement_legal_entity_id_legal_entity_id_fk"
    FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entity"("id") ON DELETE restrict,
  CONSTRAINT "payout_statement_id_payout_uq" UNIQUE ("id", "payout_id"),
  CONSTRAINT "payout_statement_relates_to_same_payout_fk"
    FOREIGN KEY ("relates_to_statement_id", "payout_id") REFERENCES "public"."payout_statement"("id", "payout_id") ON DELETE restrict,
  CONSTRAINT "payout_statement_number_uq" UNIQUE ("statement_number"),
  CONSTRAINT "payout_statement_number_check" CHECK (char_length(btrim("statement_number")) > 0),
  CONSTRAINT "payout_statement_storage_key_check" CHECK (
    "storage_key" ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$' AND "storage_key" !~ '\.\.'
  )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payout_statement_payout_idx" ON "payout_statement" ("payout_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payout_statement_entity_idx" ON "payout_statement" ("legal_entity_id", "issued_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_statement_original_uidx"
  ON "payout_statement" ("payout_id") WHERE "relates_to_statement_id" IS NULL;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "payout_statement_immutable"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'payout statements are never changed or removed; issue a new one that relates to it'
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "payout_statement_immutable_trg" ON "payout_statement";
--> statement-breakpoint
CREATE TRIGGER "payout_statement_immutable_trg"
  BEFORE UPDATE OR DELETE ON "payout_statement"
  FOR EACH ROW EXECUTE FUNCTION "payout_statement_immutable"();
--> statement-breakpoint
ALTER TABLE "bid_finance_setting" DROP CONSTRAINT IF EXISTS "bid_finance_setting_key_ck";
--> statement-breakpoint
ALTER TABLE "bid_finance_setting" ADD CONSTRAINT "bid_finance_setting_key_ck" CHECK ("key" IN ('commission_vat_treatment', 'payout_automatic_enabled', 'payout_automatic_run_day', 'payout_automatic_run_time', 'payout_default_method', 'payout_four_eyes_threshold_minor', 'payout_batch_threshold_minor', 'payout_automatic_cap_minor', 'payout_recovery_task_days', 'payout_settlement_period_business_days', 'payout_pay_by_alert_business_days', 'payout_proof_rule', 'payout_hold_days_stripe', 'payout_hold_days_recorded_bank_transfer', 'payout_hold_days_private_sale_bank_reference', 'payout_settlement_start', 'payout_paid_from_accounts')) NOT VALID;
--> statement-breakpoint
ALTER TABLE "bid_finance_setting" VALIDATE CONSTRAINT "bid_finance_setting_key_ck";
--> statement-breakpoint
ALTER TABLE "bid_finance_setting" DROP CONSTRAINT IF EXISTS "bid_finance_setting_value_ck";
--> statement-breakpoint
ALTER TABLE "bid_finance_setting" ADD CONSTRAINT "bid_finance_setting_value_ck" CHECK (
  ("key" <> 'commission_vat_treatment' OR "value" IN ('standard', 'not_registered'))
  AND ("key" <> 'payout_automatic_enabled' OR "value" IN ('on', 'off'))
  AND ("key" <> 'payout_automatic_run_day' OR "value" IN ('monday', 'tuesday', 'wednesday', 'thursday', 'friday'))
  AND ("key" <> 'payout_automatic_run_time' OR "value" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  AND ("key" <> 'payout_default_method' OR "value" IN ('stripe', 'outside_stripe'))
  AND ("key" <> 'payout_proof_rule' OR "value" IN ('at_or_above_threshold', 'always', 'optional'))
  AND ("key" <> 'payout_settlement_start' OR "value" IN ('payment_date', 'cleared_date'))
  AND ("key" NOT IN ('payout_four_eyes_threshold_minor', 'payout_batch_threshold_minor', 'payout_automatic_cap_minor', 'payout_recovery_task_days', 'payout_settlement_period_business_days', 'payout_pay_by_alert_business_days', 'payout_hold_days_stripe', 'payout_hold_days_recorded_bank_transfer', 'payout_hold_days_private_sale_bank_reference') OR "value" ~ '^[0-9]{1,12}$')
  AND ("key" <> 'payout_paid_from_accounts' OR char_length(btrim("value")) > 0)
) NOT VALID;
--> statement-breakpoint
ALTER TABLE "bid_finance_setting" VALIDATE CONSTRAINT "bid_finance_setting_value_ck";
--> statement-breakpoint
INSERT INTO "bid_finance_setting" ("key", "value") VALUES
  ('payout_automatic_enabled', 'off'),
  ('payout_automatic_run_day', 'monday'),
  ('payout_automatic_run_time', '10:00'),
  ('payout_default_method', 'stripe'),
  ('payout_four_eyes_threshold_minor', '1000000'),
  ('payout_batch_threshold_minor', '1000000'),
  ('payout_automatic_cap_minor', '500000'),
  ('payout_recovery_task_days', '30'),
  ('payout_settlement_period_business_days', '10'),
  ('payout_pay_by_alert_business_days', '2'),
  ('payout_proof_rule', 'at_or_above_threshold')
ON CONFLICT ("key") DO NOTHING;
