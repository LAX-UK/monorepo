-- Staff replies to enquiries, data (design docs/design/enquiry-staff-replies.md, SR7, SR10, SR12).
--
-- 1. marketing_enquiry_message.rfc_message_id: the RFC Message-ID header of an inbound reply
--    ("<id@host>", one id, at most 998 characters). A staff reply quotes it in In-Reply-To and
--    References so mail clients thread the answer. Inbound rows only; rows received before this
--    migration have none, and the sender falls back to the acknowledgement's id.
-- 2. marketing_enquiry_reply_draft: one saved draft of a reply per person per enquiry. Deleted
--    when the reply is sent, when the enquiry is erased, and by the daily purge once it was last
--    saved 30 days ago.
--
-- The migration is additive: the previous release neither reads nor writes the new column or
-- table, so it runs unchanged against this schema. The column is added without a default, so no
-- table rewrite.
--
-- Roles (db:roles): api_app has the default table privileges on the draft table; worker_app
-- selects and deletes (the purge and enquiry erasure) and may scrub rfc_message_id.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "marketing_enquiry_message" ADD COLUMN IF NOT EXISTS "rfc_message_id" text;
--> statement-breakpoint
ALTER TABLE "marketing_enquiry_message"
  DROP CONSTRAINT IF EXISTS "marketing_enquiry_message_rfc_message_id_check";
--> statement-breakpoint
ALTER TABLE "marketing_enquiry_message"
  ADD CONSTRAINT "marketing_enquiry_message_rfc_message_id_check"
  CHECK ("rfc_message_id" IS NULL
    OR ("direction" = 'inbound' AND char_length("rfc_message_id") <= 998)) NOT VALID;
--> statement-breakpoint
ALTER TABLE "marketing_enquiry_message"
  VALIDATE CONSTRAINT "marketing_enquiry_message_rfc_message_id_check";
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_enquiry_reply_draft" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "enquiry_id" uuid NOT NULL,
  "user_id" text NOT NULL,
  "body" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "marketing_enquiry_reply_draft_enquiry_id_fk"
    FOREIGN KEY ("enquiry_id") REFERENCES "marketing_enquiry"("id") ON DELETE cascade,
  CONSTRAINT "marketing_enquiry_reply_draft_user_id_fk"
    FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE cascade,
  CONSTRAINT "marketing_enquiry_reply_draft_body_check" CHECK (char_length("body") <= 5000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "marketing_enquiry_reply_draft_person_uidx"
  ON "marketing_enquiry_reply_draft" ("enquiry_id", "user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "marketing_enquiry_reply_draft_updated_idx"
  ON "marketing_enquiry_reply_draft" ("updated_at");
