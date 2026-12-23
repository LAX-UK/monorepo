-- Rollback for 0447_direct_bank_refund. Roll the release back first: a later release reads and
-- writes these tables. Dropping them loses every direct bank refund request, its approval and its
-- audit trail, and the sending accounts recorded for payments; refunds already recorded in the
-- books stay there. Safe when 0447 never ran. Also removes this migration's ledger row so a later
-- deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '30s';

-- The audit table refuses TRUNCATE and DELETE, but dropping the table is not either of them.
DROP TABLE IF EXISTS "direct_bank_refund_audit";

DROP TABLE IF EXISTS "direct_bank_refund";

DROP TABLE IF EXISTS "payment_bank_source";

DROP FUNCTION IF EXISTS "direct_bank_refund_audit_append_only"();
DROP FUNCTION IF EXISTS "direct_bank_refund_within_credit_note"();
DROP FUNCTION IF EXISTS "direct_bank_refund_no_delete"();
DROP FUNCTION IF EXISTS "direct_bank_refund_guard"();
DROP FUNCTION IF EXISTS "direct_bank_refund_approver_not_recorder"();
DROP FUNCTION IF EXISTS "payment_bank_source_guard"();

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1816862400000;

COMMIT;
