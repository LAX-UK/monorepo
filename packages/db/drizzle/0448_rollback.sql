-- Rollback for 0448_shop_accounting_queue. Roll the release back first: LAX Admin's Accounting
-- routes (shop_app) requeue and release documents under these rules. Restores the two guard
-- functions to the bodies 0438 (document) and 0382 (history) left, which hold api_app only, and
-- takes shop_app's write grants away in the same transaction: the guards no longer hold it to a
-- requeue or a release, so it must not keep UPDATE on the documents or INSERT on their history
-- (it would otherwise be free to set `state = 'issued'`). Its SELECT stays: the buyer's invoice
-- card read these tables before this change. db:roles needs no separate rollback; it revokes every
-- table privilege and grants again from the code, so running it on the rolled-back code does the
-- same. On the rolled-back code it also restores shop_app's earlier column-level SELECT on the
-- accounting tables (`SHOP_ACCOUNTING_READ_COLUMNS`) in place of the whole-row SELECT. Safe when
-- 0448 never ran or shop_app does not exist. Also removes this migration's ledger row so a later
-- deploy reapplies it.
BEGIN;

SET LOCAL lock_timeout = '30s';

DO $revoke$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shop_app') THEN
    -- Revoking a table's UPDATE also removes the column-level UPDATE grants db:roles gave.
    REVOKE UPDATE ON TABLE "accounting_document" FROM "shop_app";
    REVOKE INSERT, UPDATE ON TABLE "accounting_document_event" FROM "shop_app";
  END IF;
END
$revoke$;

CREATE OR REPLACE FUNCTION "accounting_document_api_requeue_only"() RETURNS trigger
LANGUAGE plpgsql AS $fn$
DECLARE
  parked boolean := starts_with(OLD."needs_review_reason", 'accounting_parked_');
  -- The rebuilt payload's line total (quantity x unit net + VAT, each line), or null when its
  -- lines are missing or empty, or any line is not an object with numeric fields.
  lines_gross numeric;
BEGIN
  IF current_user <> 'api_app' THEN
    RETURN NEW;
  END IF;
  -- Kept parked until the accountant's answer is set (0394): a seller's or artist's payout bill and
  -- its payment wait for how a payout is booked, a payout the bill cannot itemise waits for a
  -- person, and a payout paid outside Stripe names no account it was paid from. Releasing any of
  -- them is the change that ships the answer, so api_app may not move them at all.
  IF OLD."needs_review_reason" IN ('accounting_parked_seller_payout_treatment',
       'accounting_parked_artist_payout_treatment', 'accounting_parked_payout_lines_unmapped',
       'accounting_parked_payout_paid_outside_stripe') THEN
    RAISE EXCEPTION 'api_app may not move a parked payout document until its answer is set'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Kept parked until the account is named (0388): a Shop refund's credit note settled outside
  -- Stripe gives no money back from clearing, and LAX does not hold the account it went back
  -- from. api_app may not move it at all, not even released unchanged. The change that lets staff
  -- name the account lifts this line.
  IF OLD."needs_review_reason" = 'accounting_parked_refund_outside_stripe' THEN
    RAISE EXCEPTION 'api_app may not move a credit note parked until its refund''s account is named'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Kept parked with its delivery invoice (0388): a Shop credit note on an outside-UK delivery
  -- invoice waits for the accountant's answer on that delivery. The change that ships it lifts this.
  IF OLD."kind" = 'credit_note'
     AND OLD."needs_review_reason" = 'accounting_parked_vat_on_outside_uk_delivery' THEN
    RAISE EXCEPTION 'api_app may not move this parked credit note until the accountant''s answer is set'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Kept parked while the accountant's answer is not set (0385): api_app may not move a credit
  -- note whose invoice was cancelled in the books, or a courier refund's credit note parked with
  -- its delivery invoice. A buyer default's credit note is no longer one of them (0438): the
  -- answer is a credit note, so staff may release one parked before it was set.
  IF OLD."needs_review_reason" = 'accounting_parked_credited_invoice_cancelled'
     OR (OLD."kind" = 'credit_note' AND OLD."needs_review_reason" = 'accounting_parked_vat_on_delivery') THEN
    RAISE EXCEPTION 'api_app may not move this parked credit note until the accountant''s answer is set'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF jsonb_typeof(NEW."payload" -> 'lines') = 'array'
     AND jsonb_array_length(NEW."payload" -> 'lines') > 0 THEN
    -- Total over every element: a line that is not an object, or lacks a numeric field, makes
    -- the whole check false (never NULL, which bool_and and sum would skip).
    SELECT CASE WHEN bool_and(COALESCE(jsonb_typeof(l) = 'object'
                                       AND jsonb_typeof(l -> 'quantity') = 'number'
                                       AND jsonb_typeof(l -> 'unitNetPence') = 'number'
                                       AND jsonb_typeof(l -> 'vatPence') = 'number', false))
             -- The aggregate runs even when the CASE is false, so its casts are guarded too; it
             -- only counts when every line passed above, so no line is skipped.
             THEN sum(CASE WHEN jsonb_typeof(l) = 'object'
                                AND jsonb_typeof(l -> 'quantity') = 'number'
                                AND jsonb_typeof(l -> 'unitNetPence') = 'number'
                                AND jsonb_typeof(l -> 'vatPence') = 'number'
                           THEN (l ->> 'quantity')::numeric * (l ->> 'unitNetPence')::numeric
                                + (l ->> 'vatPence')::numeric END) END
      INTO lines_gross
      FROM jsonb_array_elements(NEW."payload" -> 'lines') AS l;
  END IF;
  IF NOT COALESCE((
    -- What a requeue and a release have in common: queued, nothing leased, owed or held.
    NEW."state" = 'pending'
    AND NEW."attempts" = OLD."attempts"
    AND NEW."last_error_class" IS NOT DISTINCT FROM OLD."last_error_class"
    AND NEW."lease_token" IS NULL AND NEW."lease_expires_at" IS NULL
    AND NEW."settles_at" IS NULL
    AND NEW."review_lookup" IS NULL AND NEW."needs_review_reason" IS NULL
    AND NEW."provider_id" IS NULL AND NEW."provider_number" IS NULL AND NEW."pdf_ref" IS NULL
    AND NEW."mismatch_field" IS NULL AND NEW."mismatch_difference_pence" IS NULL
    AND (
      -- Requeue: a failed document, or a cleared review that is not parked. Unchanged document.
      ((OLD."state" = 'failed'
          OR (OLD."state" = 'needs_review' AND OLD."review_lookup" = 'clear'
            AND OLD."provider_id" IS NULL AND NOT COALESCE(parked, false)))
        AND NEW."payload" = OLD."payload"
        AND NEW."net_pence" = OLD."net_pence" AND NEW."vat_pence" = OLD."vat_pence"
        AND NEW."gross_pence" = OLD."gross_pence")
      OR
      -- Release: a parked review, never sent. Only a parked delivery invoice (Bid's courier quote,
      -- or a Shop delivery outside the UK) may be rebuilt, under the same LAX reference and for
      -- the same gross (what was charged). The rebuild changes only its lines and totals (the
      -- booking): the same contact, currency, dates, number and entity (everything else in the
      -- payload is unchanged), at least one line, net + VAT = gross, the lines adding up to the
      -- gross, and the payload's totals equal to the columns.
      (OLD."state" = 'needs_review' AND OLD."review_lookup" = 'clear' AND OLD."provider_id" IS NULL
        AND parked
        AND ((NEW."payload" = OLD."payload"
            AND NEW."net_pence" = OLD."net_pence" AND NEW."vat_pence" = OLD."vat_pence"
            AND NEW."gross_pence" = OLD."gross_pence")
          OR (OLD."needs_review_reason" IN ('accounting_parked_vat_on_delivery',
                'accounting_parked_vat_on_outside_uk_delivery')
            AND OLD."kind" = 'invoice'
            AND NEW."payload" ->> 'reference' = OLD."lax_reference"
            AND NEW."payload" ->> 'kind' = 'invoice'
            AND NEW."gross_pence" = OLD."gross_pence"
            AND NEW."payload" -> 'contactReference' = OLD."payload" -> 'contactReference'
            AND NEW."payload" -> 'currency' = OLD."payload" -> 'currency'
            AND NEW."payload" -> 'issuedOn' IS NOT DISTINCT FROM OLD."payload" -> 'issuedOn'
            AND NEW."payload" -> 'dueOn' IS NOT DISTINCT FROM OLD."payload" -> 'dueOn'
            AND (NEW."payload" - 'lines' - 'totals') = (OLD."payload" - 'lines' - 'totals')
            AND NEW."net_pence" + NEW."vat_pence" = NEW."gross_pence"
            AND lines_gross = NEW."gross_pence"
            AND CASE WHEN jsonb_typeof(NEW."payload" #> '{totals,netPence}') = 'number'
                       AND jsonb_typeof(NEW."payload" #> '{totals,vatPence}') = 'number'
                       AND jsonb_typeof(NEW."payload" #> '{totals,grossPence}') = 'number'
                  THEN (NEW."payload" #>> '{totals,netPence}')::numeric = NEW."net_pence"
                    AND (NEW."payload" #>> '{totals,vatPence}')::numeric = NEW."vat_pence"
                    AND (NEW."payload" #>> '{totals,grossPence}')::numeric = NEW."gross_pence"
                  ELSE false END)))
    )
  ), false) THEN
    RAISE EXCEPTION 'api_app may only requeue a failed or cleared document, or release a parked one, to pending'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION "accounting_document_event_api_requeue_only"() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  IF current_user <> 'api_app' THEN
    RETURN NEW;
  END IF;
  IF NOT COALESCE((
    NEW."to_state" = 'pending'
    AND jsonb_typeof(NEW."detail" -> 'requestedBy') = 'string'
    AND NEW."detail" ->> 'requestedBy' <> ''
    AND EXISTS (
      SELECT 1 FROM "accounting_document" d
       WHERE d."id" = NEW."document_id" AND d."state" = 'pending' AND d."attempts" = NEW."attempts"
    )
    AND (
      (NEW."action" = 'requeue'
        AND NEW."from_state" IN ('failed', 'needs_review')
        AND NEW."detail" - 'requestedBy' = '{}'::jsonb)
      OR
      (NEW."action" = 'release'
        AND NEW."from_state" = 'needs_review'
        AND jsonb_typeof(NEW."detail" -> 'parked') = 'string'
        AND jsonb_typeof(NEW."detail" -> 'rebuilt') = 'boolean'
        AND NEW."detail" - 'requestedBy' - 'parked' - 'rebuilt' = '{}'::jsonb)
    )
  ), false) THEN
    RAISE EXCEPTION 'api_app may only record a requeue or a release, with who asked for it'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$fn$;

DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1816948800000;

COMMIT;
