-- Retries of the stored PDF copy of an issued accounting document, with a back-off and a cap.
-- The worker asks Books for the PDF of each issued Bid and Shop invoice (and Bid credit note) that
-- has no copy yet, on every tick; a PDF that never arrives made one Books call per tick, for ever,
-- out of the shared daily budget. This table remembers each failed attempt: how many, when the next
-- one may be made (exponential back-off), and, once the cap is reached, when LAX gave up (no further
-- fetch is made, and the worker raises an alert naming the document).
--
-- A copy row exists only once a PDF is stored, so the failures need a table of their own: one row per
-- document, created by its first failure. The row is left in place when a later attempt succeeds
-- (the copy then exists and the document is no longer listed). To try a document again after LAX
-- gave up, delete its row here (staff, as the database owner; no application role can).
--
-- Roles (db:roles): worker_app inserts and reads the rows and updates the counters, never the
-- document id; no other role has access. Additive: a new table nothing reads until the new release
-- is running.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "accounting_document_copy_attempt" (
  "document_id" uuid PRIMARY KEY NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "last_attempt_at" timestamp with time zone NOT NULL,
  "next_attempt_at" timestamp with time zone NOT NULL,
  "last_reason" text NOT NULL,
  "gave_up_at" timestamp with time zone,
  CONSTRAINT "accounting_document_copy_attempt_document_fkey"
    FOREIGN KEY ("document_id") REFERENCES "accounting_document"("id") ON DELETE RESTRICT,
  CONSTRAINT "accounting_document_copy_attempt_attempts_ck" CHECK ("attempts" >= 0),
  CONSTRAINT "accounting_document_copy_attempt_reason_ck"
    CHECK ("last_reason" ~ '^[a-z0-9_]{1,100}$')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "accounting_document_copy_attempt_gave_up_idx"
  ON "accounting_document_copy_attempt" ("gave_up_at")
  WHERE "gave_up_at" IS NOT NULL;
