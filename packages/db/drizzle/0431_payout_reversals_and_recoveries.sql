-- Partial reversals of seller transfers, and money recovered from sellers who owe it back.
--
-- payout_disbursement_reversal: one row per reversal Stripe made of a transfer, keyed by Stripe's
-- reversal ID (unique across all transfers). It is what makes recording a reversal idempotent
-- however often, and in whatever order, Stripe reports it; a transfer's reversed total
-- (payout_disbursement.reversed_amount_minor) is the sum of its rows.
--
-- A reversal flagged `legacy` was already counted in the transfer's total (a transfer backfilled
-- from a payout that was reversed before reversals were recorded one by one): it is recorded so
-- Stripe's list can be matched, and no credit was made for it.
--
-- payout_reversal_request: staff asking Stripe to reverse part of a transfer. It is written, and
-- the amount reserved against what the seller owes, before Stripe is asked, so two recoveries of
-- one debt cannot both go ahead; it is settled when the reversal is recorded.
--
-- A settled or cancelled request is final: a trigger refuses any later update.
--
-- payout_recovery: money a seller paid back by other means, recorded by staff (date, method,
-- reference). A reference is recorded once per seller.
--
-- The credit line each one puts on a seller's ledger carries the reversal's Stripe ID, or
-- `recovery:` and the recovery's ID, as its source_event_id; the rows themselves are never updated.
--
-- payout_line gains the kind `recovery` (a credit that clears what a seller owed: a Stripe reversal
-- or money they paid back), which needs no buyer payment like a refund line. A line may also be
-- held because of a recovery: a Stripe reversal that matches nothing the seller owes waits for a
-- finance decision, and never joins a payout by itself. Existing rows satisfy both checks unchanged.
--
-- Roles (db:roles): api_app adds and reads the tables and never deletes a row; they are the finance
-- record of what came back. It updates a request only to settle or cancel it. worker_app reads them. No other role has access.
--
-- The tables are new and the constraint change is on a small table, so nothing here needs the
-- online index step.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payout_disbursement_reversal" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "disbursement_id" uuid NOT NULL,
  "stripe_reversal_id" text NOT NULL,
  "amount_minor" bigint NOT NULL,
  "stripe_event_id" text,
  "requested_by_user_id" text,
  "legacy" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payout_disbursement_reversal_disbursement_id_fk"
    FOREIGN KEY ("disbursement_id") REFERENCES "public"."payout_disbursement"("id") ON DELETE restrict,
  CONSTRAINT "payout_disbursement_reversal_requested_by_user_id_fk"
    FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_disbursement_reversal_amount_check" CHECK ("amount_minor" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_disbursement_reversal_stripe_uidx"
  ON "payout_disbursement_reversal" ("stripe_reversal_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payout_disbursement_reversal_disbursement_idx"
  ON "payout_disbursement_reversal" ("disbursement_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payout_reversal_request" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "disbursement_id" uuid NOT NULL,
  "amount_minor" bigint NOT NULL,
  "requested_by_user_id" text NOT NULL,
  "idempotency_key" text NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "stripe_reversal_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "settled_at" timestamp with time zone,
  CONSTRAINT "payout_reversal_request_disbursement_id_fk"
    FOREIGN KEY ("disbursement_id") REFERENCES "public"."payout_disbursement"("id") ON DELETE restrict,
  CONSTRAINT "payout_reversal_request_requested_by_user_id_fk"
    FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_reversal_request_amount_check" CHECK ("amount_minor" > 0),
  CONSTRAINT "payout_reversal_request_status_check" CHECK (
    "status" IN ('open', 'settled', 'cancelled')
    AND (("status" = 'open') = ("settled_at" IS NULL))
    AND ("status" <> 'settled' OR "stripe_reversal_id" IS NOT NULL)
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_reversal_request_key_uidx"
  ON "payout_reversal_request" ("idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payout_reversal_request_disbursement_idx"
  ON "payout_reversal_request" ("disbursement_id");
--> statement-breakpoint
-- A request that is settled or cancelled is final: nothing moves it again, for any role.
CREATE OR REPLACE FUNCTION "payout_reversal_request_final"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" IN ('settled', 'cancelled') THEN
    RAISE EXCEPTION 'a settled or cancelled reversal request does not change' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "payout_reversal_request_final" ON "payout_reversal_request";
--> statement-breakpoint
CREATE TRIGGER "payout_reversal_request_final"
  BEFORE UPDATE ON "payout_reversal_request"
  FOR EACH ROW EXECUTE FUNCTION "payout_reversal_request_final"();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payout_recovery" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "legal_entity_id" uuid NOT NULL,
  "payout_id" uuid NOT NULL,
  "amount_minor" bigint NOT NULL,
  "received_on" date NOT NULL,
  "method" text NOT NULL,
  "method_other" text,
  "reference" text NOT NULL,
  "note" text,
  "recorded_by_user_id" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payout_recovery_legal_entity_id_fk"
    FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entity"("id") ON DELETE restrict,
  CONSTRAINT "payout_recovery_payout_id_fk"
    FOREIGN KEY ("payout_id") REFERENCES "public"."payout"("id") ON DELETE restrict,
  CONSTRAINT "payout_recovery_recorded_by_user_id_fk"
    FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_recovery_amount_check" CHECK ("amount_minor" > 0),
  CONSTRAINT "payout_recovery_method_check" CHECK (
    "method" IN ('bank_transfer', 'cheque', 'other')
    AND ("method" <> 'other' OR COALESCE(char_length(btrim("method_other")) BETWEEN 1 AND 60, false))
    AND ("method" = 'other' OR "method_other" IS NULL)
  ),
  CONSTRAINT "payout_recovery_reference_check" CHECK (
    char_length("reference") BETWEEN 3 AND 100 AND ("note" IS NULL OR char_length("note") <= 500)
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_recovery_reference_uidx"
  ON "payout_recovery" ("legal_entity_id", lower("reference"));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payout_recovery_payout_idx" ON "payout_recovery" ("payout_id");
--> statement-breakpoint
ALTER TABLE "payout_line" DROP CONSTRAINT IF EXISTS "payout_line_location_ck";
--> statement-breakpoint
ALTER TABLE "payout_line" ADD CONSTRAINT "payout_line_location_ck" CHECK (("payout_id" IS NOT NULL AND "held_at" IS NULL AND "held_reason" IS NULL AND "held_cause" IS NULL AND "held_legal_entity_id" IS NULL) OR ("payout_id" IS NULL AND "held_at" IS NOT NULL AND "held_reason" IS NOT NULL AND "held_cause" IS NOT NULL AND "held_cause" IN ('dispute', 'refund', 'staff', 'recovery') AND "held_legal_entity_id" IS NOT NULL)) NOT VALID;
--> statement-breakpoint
ALTER TABLE "payout_line" VALIDATE CONSTRAINT "payout_line_location_ck";
--> statement-breakpoint
ALTER TABLE "payout_line" DROP CONSTRAINT IF EXISTS "payout_line_payment_required";
--> statement-breakpoint
ALTER TABLE "payout_line" ADD CONSTRAINT "payout_line_payment_required" CHECK ("kind" = 'adjustment' OR "kind" IN ('refund', 'dispute', 'chargeback', 'reversal', 'recovery') OR "payment_id" IS NOT NULL OR "private_sale_deal_id" IS NOT NULL) NOT VALID;
--> statement-breakpoint
ALTER TABLE "payout_line" VALIDATE CONSTRAINT "payout_line_payment_required";
