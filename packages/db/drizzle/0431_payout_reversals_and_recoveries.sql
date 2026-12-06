-- Partial reversals of seller transfers, and money recovered from sellers who owe it back.
--
-- payout_disbursement_reversal: one row per reversal Stripe made of a transfer, keyed by Stripe's
-- reversal ID (unique across all transfers). It is what makes recording a reversal idempotent
-- however often, and in whatever order, Stripe reports it; a transfer's reversed total
-- (payout_disbursement.reversed_amount_minor) is the sum of its rows.
--
-- payout_recovery: money a seller paid back by other means, recorded by staff (date, method,
-- reference). A reference is recorded once per seller.
--
-- A line held for the seller's next payout may now be held because of a recovery: the held-cause
-- check gains 'recovery'. Existing rows satisfy it unchanged.
--
-- Roles (db:roles): api_app adds and reads both tables and never updates or deletes a row; they
-- are the finance record of what came back. worker_app reads them. No other role has access.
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
  "line_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payout_disbursement_reversal_disbursement_id_fk"
    FOREIGN KEY ("disbursement_id") REFERENCES "public"."payout_disbursement"("id") ON DELETE restrict,
  CONSTRAINT "payout_disbursement_reversal_requested_by_user_id_fk"
    FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_disbursement_reversal_line_id_fk"
    FOREIGN KEY ("line_id") REFERENCES "public"."payout_line"("id") ON DELETE set null,
  CONSTRAINT "payout_disbursement_reversal_amount_check" CHECK ("amount_minor" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payout_disbursement_reversal_stripe_uidx"
  ON "payout_disbursement_reversal" ("stripe_reversal_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payout_disbursement_reversal_disbursement_idx"
  ON "payout_disbursement_reversal" ("disbursement_id");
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
  "line_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payout_recovery_legal_entity_id_fk"
    FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entity"("id") ON DELETE restrict,
  CONSTRAINT "payout_recovery_payout_id_fk"
    FOREIGN KEY ("payout_id") REFERENCES "public"."payout"("id") ON DELETE restrict,
  CONSTRAINT "payout_recovery_recorded_by_user_id_fk"
    FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payout_recovery_line_id_fk"
    FOREIGN KEY ("line_id") REFERENCES "public"."payout_line"("id") ON DELETE set null,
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
