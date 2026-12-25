-- LAX Admin's Finance › Accounting (shop-api, role shop_app) puts a refused accounting document back
-- in the queue and releases a parked one, exactly as the Bid API (api_app) does. Column grants
-- cannot limit the values written, so the two triggers that hold api_app to those moves (0379, last
-- changed by 0438 for the document and 0382 for its history) now hold shop_app to them too: the
-- only change to either function is the early exit, which was `current_user <> 'api_app'`. Every
-- rule in them, including the parked documents neither role may move, is unchanged.
--
-- Defence in depth: shop_app may move a document only when it is London Art Exchange Ltd's
-- (`legal_entity = 'london_art_exchange'`), and add a history row only for such a document. The
-- Bid API's company is out of reach of a LAX Admin token even if a route forgot to scope it.
--
-- No table, column or grant changes here. shop_app's privileges (read the documents and their
-- history, the requeue and release columns, add history rows, the release basis function and the
-- non-secret columns of the Books connection, never its tokens) are granted by db:roles.
SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "accounting_document_api_requeue_only"() RETURNS trigger
LANGUAGE plpgsql AS $fn$
DECLARE
  parked boolean := starts_with(OLD."needs_review_reason", 'accounting_parked_');
  -- The rebuilt payload's line total (quantity x unit net + VAT, each line), or null when its
  -- lines are missing or empty, or any line is not an object with numeric fields.
  lines_gross numeric;
BEGIN
  IF current_user NOT IN ('api_app', 'shop_app') THEN
    RETURN NEW;
  END IF;
  -- LAX Admin's role moves London Art Exchange Ltd's documents only.
  IF current_user = 'shop_app' AND OLD."legal_entity" IS DISTINCT FROM 'london_art_exchange' THEN
    RAISE EXCEPTION 'shop_app may only move a London Art Exchange document'
      USING ERRCODE = 'insufficient_privilege';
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
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "accounting_document_event_api_requeue_only"() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  IF current_user NOT IN ('api_app', 'shop_app') THEN
    RETURN NEW;
  END IF;
  -- LAX Admin's role records history for London Art Exchange Ltd's documents only.
  IF current_user = 'shop_app' AND NOT EXISTS (
    SELECT 1 FROM "accounting_document" d
     WHERE d."id" = NEW."document_id" AND d."legal_entity" = 'london_art_exchange'
  ) THEN
    RAISE EXCEPTION 'shop_app may only record history for a London Art Exchange document'
      USING ERRCODE = 'insufficient_privilege';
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
