import { laxReference } from "@auction/accounting-domain";
import { type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/** `LAX-BID-INV-`: the front of every Bid invoice's LAX reference, taken from the one builder. */
const BID_INVOICE_REFERENCE_PREFIX = (() => {
  const built = laxReference("bid", "invoice", "0");
  if (!built.ok) throw new Error("bid invoice reference cannot be built");
  return built.value.slice(0, -1);
})();

/**
 * The number Books issued for a Bid invoice, as a subquery for a buyer-facing read: only while
 * Bid is aimed at Books live, for a document issued live under that number, whose PDF copy LAX
 * holds (not a rehearsal's), and while the invoice is not cancelled. Otherwise null, and the
 * buyer sees the invoice as not issued yet. Reads LAX's own accounting tables only.
 */
export function booksIssuedInvoiceNumber(invoiceId: AnyPgColumn): SQL<string | null> {
  return sql<string | null>`(
    select d.provider_number
      from accounting_document d
      join accounting_document_copy c on c.document_id = d.id
      join accounting_source_setting s on s.product = 'bid'
     where d.product = 'bid'
       and d.kind = 'invoice'
       and d.target_provider = 'books'
       and d.target_mode = 'live'
       and s.books_mode = 'live'
       and d.state = 'issued'
       and d.provider_number is not null
       and c.rehearsal = false
       and d.lax_reference = ${BID_INVOICE_REFERENCE_PREFIX} || lower(${invoiceId}::text)
       and not exists (
         select 1 from bid_invoice bi where bi.id = ${invoiceId} and bi.voided_at is not null)
     order by d.created_at, d.id
     limit 1)`;
}
