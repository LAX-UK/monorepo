-- Rollback for 0436_enquiry_reply_data. Turn ENQUIRY_STAFF_REPLIES_ENABLED off and roll the
-- release back first: the new release writes drafts and the inbound Message-ID. Saved drafts are
-- dropped with their table (they are unsent text, kept at most 30 days) and the stored Message-ID
-- headers with their column; replies staff already sent stay on their threads, and later
-- replies fall back to the acknowledgement's id for threading.
-- Safe when 0436 never ran. Also removes this migration's ledger row so a later deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '5s';

DROP TABLE IF EXISTS "marketing_enquiry_reply_draft";
ALTER TABLE "marketing_enquiry_message"
  DROP CONSTRAINT IF EXISTS "marketing_enquiry_message_rfc_message_id_check",
  DROP COLUMN IF EXISTS "rfc_message_id";

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815912000000;

COMMIT;
