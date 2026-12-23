import { laxReference } from "@auction/accounting-domain";
import { type SQL, getTableName, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/** `LAX-BID-INV-`: the front of every Bid invoice's LAX reference, taken from the one builder. */
const BID_INVOICE_REFERENCE_PREFIX = (() => {
  const built = laxReference("bid", "invoice", "0");
  if (!built.ok) throw new Error("bid invoice reference cannot be built");
  return built.value.slice(0, -1);
})();

/**
 * The invoice a buyer is shown for a Bid invoice:
 * - `books`: Books issued it live and LAX holds its stored copy; `number` is Books' number and
 *   `documentId` the document the copy is served under.
 * - `lax`: Books does not issue this invoice to the buyer, so it is LAX's own invoice; `number` is
 *   its own number (null until assigned) and there is no document.
 * An invoice that is preparing, delayed or cancelled has no facts at all (null).
 */
export type BuyerInvoiceFacts =
  | { kind: "books"; number: string; documentId: string }
  | { kind: "lax"; number: string | null; documentId: null };

/**
 * The SQL form of `invoiceStandingOf` (accounting-domain `standing.ts`), for buyer-facing reads of
 * many invoices at once. One scalar subquery per invoice, reading LAX's own tables only:
 * - Bid aimed at Books live: issued (live document, number, stored non-rehearsal copy) gives the
 *   Books number and copy; a cancelled invoice, or one not issued yet (preparing or delayed),
 *   gives null.
 * - Anything else (Books off, a rehearsal, the test organisation): LAX's own invoice while it is
 *   not voided, else null.
 * Write it once per query: select it as one column and filter on that column's alias.
 */
export function buyerInvoiceFactsSql(invoiceId: AnyPgColumn): SQL<BuyerInvoiceFacts | null> {
  // Always table-qualified: a single-table select renders a bare column, which the subquery's own
  // `bid_invoice` would capture.
  const outer = sql`${sql.identifier(getTableName(invoiceId.table))}.${sql.identifier(invoiceId.name)}`;
  return sql<BuyerInvoiceFacts | null>`(
    select case
      when coalesce(s.books_mode, 'off') = 'live' then (
        select jsonb_build_object('kind', 'books', 'number', d.provider_number, 'documentId', d.id)
          from accounting_document d
          join accounting_document_copy c on c.document_id = d.id
         where bi.voided_at is null
           and d.legal_entity = 'london_auction_xchange'
           and d.product = 'bid'
           and d.kind = 'invoice'
           and d.target_provider = 'books'
           and d.target_mode = 'live'
           and d.state = 'issued'
           and d.provider_number is not null
           and d.provider_number <> ''
           and c.rehearsal = false
           and d.lax_reference = ${BID_INVOICE_REFERENCE_PREFIX} || lower(bi.id::text)
         order by d.created_at, d.id
         limit 1)
      when bi.voided_at is null
        then jsonb_build_object('kind', 'lax', 'number', bi.number, 'documentId', null)
      end
      from bid_invoice bi
      left join accounting_source_setting s on s.product = 'bid'
     where bi.id = ${outer})`.mapWith((value: unknown) =>
    typeof value === "string"
      ? (JSON.parse(value) as BuyerInvoiceFacts)
      : (value as BuyerInvoiceFacts | null),
  );
}
