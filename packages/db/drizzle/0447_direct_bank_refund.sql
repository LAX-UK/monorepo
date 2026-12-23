-- Refunds paid outside Stripe, straight back to the account the money came from (buyer default
-- rules, rule 3b): one staff member requests, a different one approves, then it is recorded in the
-- books against the credit note that cancelled the invoice.
--
-- Three new tables, nothing existing changes, so the running release is unaffected:
--   payment_bank_source       the known sending (source) account of a bank payment. The full account
--                             number lives only here, readable by api_app alone.
--   direct_bank_refund        the request -> approval -> recorded life of one refund. The destination
--                             is not typed in: a composite foreign key ties the refund's sort code and
--                             last four digits to the payment's source row, so no other account can
--                             be written. The approver can never be the requester (CHECK, so a direct
--                             UPDATE cannot get around it either). A credit note has at most one.
--   direct_bank_refund_audit  append-only history, refusals included; holds masked data only.
--
-- Roles (db:roles): api_app inserts and reads all three and updates the approval and recording
-- columns of direct_bank_refund only; worker_app reads direct_bank_refund and its audit, adds audit
-- rows, and updates only the books_* columns. Neither role deletes anything, and worker_app has no
-- access to payment_bank_source.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payment_bank_source" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "payment_id" uuid NOT NULL,
  "sort_code" text NOT NULL,
  "account_number" text NOT NULL,
  "account_last4" text GENERATED ALWAYS AS (right("account_number", 4)) STORED NOT NULL,
  "recorded_by" text NOT NULL,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "payment_bank_source_payment_id_payment_id_fk"
    FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE restrict,
  CONSTRAINT "payment_bank_source_recorded_by_user_id_fk"
    FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "payment_bank_source_payment_uq" UNIQUE ("payment_id"),
  CONSTRAINT "payment_bank_source_destination_uq" UNIQUE ("id", "sort_code", "account_last4"),
  CONSTRAINT "payment_bank_source_sort_code_check" CHECK ("sort_code" ~ '^[0-9]{6}$'),
  CONSTRAINT "payment_bank_source_account_number_check" CHECK ("account_number" ~ '^[0-9]{8}$')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "direct_bank_refund" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "idempotency_key" text NOT NULL,
  "payment_id" uuid NOT NULL,
  "bank_source_id" uuid NOT NULL,
  "sort_code" text NOT NULL,
  "account_last4" text NOT NULL,
  "credit_note_document_id" uuid NOT NULL,
  "credit_note_reference" text NOT NULL,
  "amount_pence" integer NOT NULL,
  "reason" text NOT NULL,
  "status" text DEFAULT 'requested' NOT NULL,
  "requested_by" text NOT NULL,
  "requested_at" timestamp with time zone DEFAULT now() NOT NULL,
  "approved_by" text,
  "approved_at" timestamp with time zone,
  "paid_on" date,
  "recorded_by" text,
  "recorded_at" timestamp with time zone,
  "books_outcome" text,
  "books_settled_at" timestamp with time zone,
  "books_reason" text,
  "books_rehearsal" boolean,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "direct_bank_refund_idempotency_key_uq" UNIQUE ("idempotency_key"),
  CONSTRAINT "direct_bank_refund_payment_id_payment_id_fk"
    FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE restrict,
  -- The destination lock: only the source account on record can be named.
  CONSTRAINT "direct_bank_refund_destination_fk"
    FOREIGN KEY ("bank_source_id", "sort_code", "account_last4")
    REFERENCES "public"."payment_bank_source"("id", "sort_code", "account_last4") ON DELETE restrict,
  CONSTRAINT "direct_bank_refund_credit_note_fk"
    FOREIGN KEY ("credit_note_document_id") REFERENCES "public"."accounting_document"("id") ON DELETE restrict,
  CONSTRAINT "direct_bank_refund_requested_by_user_id_fk"
    FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "direct_bank_refund_approved_by_user_id_fk"
    FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "direct_bank_refund_recorded_by_user_id_fk"
    FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "direct_bank_refund_amount_check" CHECK ("amount_pence" > 0),
  CONSTRAINT "direct_bank_refund_reason_check" CHECK (char_length(btrim("reason")) BETWEEN 10 AND 1000),
  CONSTRAINT "direct_bank_refund_status_check" CHECK ("status" IN ('requested', 'approved', 'recorded')),
  CONSTRAINT "direct_bank_refund_two_people_check" CHECK (
    "approved_by" IS NULL OR "approved_by" <> "requested_by"
  ),
  CONSTRAINT "direct_bank_refund_status_columns_check" CHECK (
    ("status" = 'requested' AND "approved_by" IS NULL AND "approved_at" IS NULL
      AND "paid_on" IS NULL AND "recorded_by" IS NULL AND "recorded_at" IS NULL)
    OR ("status" = 'approved' AND "approved_by" IS NOT NULL AND "approved_at" IS NOT NULL
      AND "paid_on" IS NULL AND "recorded_by" IS NULL AND "recorded_at" IS NULL)
    OR ("status" = 'recorded' AND "approved_by" IS NOT NULL AND "approved_at" IS NOT NULL
      AND "paid_on" IS NOT NULL AND "recorded_by" IS NOT NULL AND "recorded_at" IS NOT NULL)
  ),
  CONSTRAINT "direct_bank_refund_books_outcome_check" CHECK (
    "books_outcome" IS NULL OR "books_outcome" IN ('refunded', 'already_refunded', 'rejected')
  ),
  CONSTRAINT "direct_bank_refund_books_columns_check" CHECK (
    ("books_outcome" IS NULL AND "books_settled_at" IS NULL AND "books_rehearsal" IS NULL
      AND "books_reason" IS NULL)
    OR ("status" = 'recorded' AND "books_outcome" IS NOT NULL AND "books_settled_at" IS NOT NULL
      AND "books_rehearsal" IS NOT NULL)
  )
);
--> statement-breakpoint
-- A credit note has at most one direct bank refund: Books holds one refund per credit note.
CREATE UNIQUE INDEX IF NOT EXISTS "direct_bank_refund_credit_note_uidx"
  ON "direct_bank_refund" ("credit_note_document_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "direct_bank_refund_status_idx"
  ON "direct_bank_refund" ("status", "requested_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "direct_bank_refund_payment_idx" ON "direct_bank_refund" ("payment_id");
--> statement-breakpoint
-- What may change after the request: the approval, the recording and the books answer, in order.
-- Holds for every role, the owner included.
CREATE OR REPLACE FUNCTION "direct_bank_refund_guard"() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW."idempotency_key" IS DISTINCT FROM OLD."idempotency_key"
     OR NEW."payment_id" IS DISTINCT FROM OLD."payment_id"
     OR NEW."bank_source_id" IS DISTINCT FROM OLD."bank_source_id"
     OR NEW."sort_code" IS DISTINCT FROM OLD."sort_code"
     OR NEW."account_last4" IS DISTINCT FROM OLD."account_last4"
     OR NEW."credit_note_document_id" IS DISTINCT FROM OLD."credit_note_document_id"
     OR NEW."credit_note_reference" IS DISTINCT FROM OLD."credit_note_reference"
     OR NEW."amount_pence" IS DISTINCT FROM OLD."amount_pence"
     OR NEW."reason" IS DISTINCT FROM OLD."reason"
     OR NEW."requested_by" IS DISTINCT FROM OLD."requested_by"
     OR NEW."requested_at" IS DISTINCT FROM OLD."requested_at" THEN
    RAISE EXCEPTION 'a direct bank refund request is never rewritten'
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF NOT (
    OLD."status" = NEW."status"
    OR (OLD."status" = 'requested' AND NEW."status" = 'approved')
    OR (OLD."status" = 'approved' AND NEW."status" = 'recorded')
  ) THEN
    RAISE EXCEPTION 'a direct bank refund goes requested, approved, recorded and no other way'
      USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD."approved_by" IS NOT NULL AND (
       NEW."approved_by" IS DISTINCT FROM OLD."approved_by"
       OR NEW."approved_at" IS DISTINCT FROM OLD."approved_at") THEN
    RAISE EXCEPTION 'an approval is never rewritten' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD."recorded_by" IS NOT NULL AND (
       NEW."recorded_by" IS DISTINCT FROM OLD."recorded_by"
       OR NEW."recorded_at" IS DISTINCT FROM OLD."recorded_at"
       OR NEW."paid_on" IS DISTINCT FROM OLD."paid_on") THEN
    RAISE EXCEPTION 'a recording is never rewritten' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD."books_outcome" IS NOT NULL AND (
       NEW."books_outcome" IS DISTINCT FROM OLD."books_outcome"
       OR NEW."books_settled_at" IS DISTINCT FROM OLD."books_settled_at"
       OR NEW."books_reason" IS DISTINCT FROM OLD."books_reason"
       OR NEW."books_rehearsal" IS DISTINCT FROM OLD."books_rehearsal") THEN
    RAISE EXCEPTION 'the books answer is never rewritten' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$fn$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "direct_bank_refund_guard" ON "direct_bank_refund";
--> statement-breakpoint
CREATE TRIGGER "direct_bank_refund_guard"
  BEFORE UPDATE ON "direct_bank_refund"
  FOR EACH ROW EXECUTE FUNCTION "direct_bank_refund_guard"();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "direct_bank_refund_no_delete"() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  RAISE EXCEPTION 'direct_bank_refund rows are never removed (% refused)', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$fn$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "direct_bank_refund_no_delete" ON "direct_bank_refund";
--> statement-breakpoint
CREATE TRIGGER "direct_bank_refund_no_delete"
  BEFORE DELETE ON "direct_bank_refund"
  FOR EACH ROW EXECUTE FUNCTION "direct_bank_refund_no_delete"();
--> statement-breakpoint
-- A refund is never more than its credit note's gross. Checked when the transaction commits, so it
-- also holds against whatever the service did first (the credit note carries its gross as a column).
CREATE OR REPLACE FUNCTION "direct_bank_refund_within_credit_note"() RETURNS trigger
LANGUAGE plpgsql AS $fn$
DECLARE
  gross bigint;
BEGIN
  SELECT "gross_pence" INTO gross FROM "accounting_document" WHERE "id" = NEW."credit_note_document_id";
  IF gross IS NULL OR NEW."amount_pence" > gross THEN
    RAISE EXCEPTION 'a direct bank refund of % exceeds its credit note (%)', NEW."amount_pence", gross
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$fn$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "direct_bank_refund_within_credit_note" ON "direct_bank_refund";
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER "direct_bank_refund_within_credit_note"
  AFTER INSERT OR UPDATE OF "amount_pence", "credit_note_document_id" ON "direct_bank_refund"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "direct_bank_refund_within_credit_note"();
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "direct_bank_refund_audit" (
  "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY NOT NULL,
  "refund_id" uuid,
  "idempotency_key" text,
  "action" text NOT NULL,
  "actor_id" text,
  "detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "direct_bank_refund_audit_refund_id_fk"
    FOREIGN KEY ("refund_id") REFERENCES "public"."direct_bank_refund"("id") ON DELETE restrict,
  CONSTRAINT "direct_bank_refund_audit_actor_id_user_id_fk"
    FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict,
  CONSTRAINT "direct_bank_refund_audit_action_check" CHECK (
    "action" IN ('requested', 'approved', 'refused', 'recorded_in_books', 'books_refunded', 'books_rejected')
  )
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "direct_bank_refund_audit_refund_idx"
  ON "direct_bank_refund_audit" ("refund_id", "id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "direct_bank_refund_audit_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  RAISE EXCEPTION 'direct_bank_refund_audit is append-only (% refused)', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$fn$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "direct_bank_refund_audit_no_change" ON "direct_bank_refund_audit";
--> statement-breakpoint
CREATE TRIGGER "direct_bank_refund_audit_no_change"
  BEFORE UPDATE OR DELETE ON "direct_bank_refund_audit"
  FOR EACH ROW EXECUTE FUNCTION "direct_bank_refund_audit_append_only"();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "direct_bank_refund_audit_no_truncate" ON "direct_bank_refund_audit";
--> statement-breakpoint
CREATE TRIGGER "direct_bank_refund_audit_no_truncate"
  BEFORE TRUNCATE ON "direct_bank_refund_audit"
  FOR EACH STATEMENT EXECUTE FUNCTION "direct_bank_refund_audit_append_only"();
