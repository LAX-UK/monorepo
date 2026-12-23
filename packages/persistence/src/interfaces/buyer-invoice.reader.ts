import type { BuyerInvoiceFacts } from "../lib/buyer-invoice-facts.js";

export type { BuyerInvoiceFacts };

/**
 * What a buyer is shown of their Bid invoices, for a list of them, in one read. The same rule as
 * the purchase page's invoice card (accounting-domain `invoiceStandingOf`): Books' number and
 * stored copy once issued live, LAX's own invoice while Books is not live, nothing for an invoice
 * that is preparing, delayed or cancelled. Reads LAX's own tables only.
 */
export interface IBuyerInvoiceReader {
  /** By invoice id; an invoice with nothing to show is absent. */
  readMany(invoiceIds: readonly string[]): Promise<Map<string, BuyerInvoiceFacts>>;
}
