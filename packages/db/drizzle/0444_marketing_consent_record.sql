-- The marketing choice a person made in their browser when they started a payment or an identity
-- check, kept against that action so the server event that finishes it (a captured payment, an
-- approved check) can be sent only when the choice was yes. One row per action, keyed by
-- (action_kind, action_id); starting the same action again replaces the row and a later "no" revokes
-- it. The row holds the consent cookie's version and time, whether Marketing was offered, and the
-- Meta browser identifiers (_fbp, _fbc) from that browser; no IP address, user agent or page URL.
-- Rows are purged 90 days after captured_at by a daily worker job, deleted with the person on
-- erasure, and removed by the foreign key if the user row goes.
--
-- Roles (db:roles): worker_app has SELECT and DELETE only (retention purge and erasure); the API
-- role reads and writes it through its default table grants. Additive: a new table nothing reads or writes
-- until the release that uses it is running. There is no backfill: there is no past choice to carry.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_consent_record" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "subject_id" text NOT NULL,
  "action_kind" text NOT NULL,
  "action_id" text NOT NULL,
  "consent_version" integer NOT NULL,
  "consent_chosen_at" timestamp with time zone NOT NULL,
  "marketing_offered" boolean NOT NULL,
  "fbp" text,
  "fbc" text,
  "captured_at" timestamp with time zone DEFAULT now() NOT NULL,
  "revoked_at" timestamp with time zone,
  "revoked_reason" text,
  "used_at" timestamp with time zone,
  CONSTRAINT "marketing_consent_record_subject_id_user_id_fk"
    FOREIGN KEY ("subject_id") REFERENCES "user"("id") ON DELETE CASCADE,
  CONSTRAINT "marketing_consent_record_action_key" UNIQUE ("action_kind", "action_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_consent_record_open_subject_idx"
  ON "marketing_consent_record" ("subject_id")
  WHERE "revoked_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_consent_record_captured_at_idx"
  ON "marketing_consent_record" ("captured_at");
