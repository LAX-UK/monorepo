import type { Database } from "@auction/db";
import { bidInvoice } from "@auction/db/schema";
import { inArray } from "drizzle-orm";
import type { BuyerInvoiceFacts, IBuyerInvoiceReader } from "../interfaces/buyer-invoice.reader.js";
import { buyerInvoiceFactsSql } from "../lib/buyer-invoice-facts.js";

export class DrizzleBuyerInvoiceReader implements IBuyerInvoiceReader {
  constructor(private readonly db: Pick<Database, "select">) {}

  async readMany(invoiceIds: readonly string[]): Promise<Map<string, BuyerInvoiceFacts>> {
    const out = new Map<string, BuyerInvoiceFacts>();
    const ids = [...new Set(invoiceIds)];
    if (ids.length === 0) return out;
    const rows = await this.db
      .select({ id: bidInvoice.id, facts: buyerInvoiceFactsSql(bidInvoice.id) })
      .from(bidInvoice)
      .where(inArray(bidInvoice.id, ids));
    for (const row of rows) if (row.facts) out.set(row.id, row.facts);
    return out;
  }
}
