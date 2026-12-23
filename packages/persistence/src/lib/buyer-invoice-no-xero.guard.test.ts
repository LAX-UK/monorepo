import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The readers that feed a buyer's pages with invoice facts (the Bid portfolio, workspace search,
 * the buyer invoice list) read LAX's own tables only: no Xero column, reference or link.
 */
const src = join(dirname(fileURLToPath(import.meta.url)), "..");

const FILES = [
  "lib/buyer-invoice-facts.ts",
  "repositories/drizzle-buyer-invoice.reader.ts",
  "repositories/drizzle-bid-portfolio.reader.ts",
  "repositories/drizzle-account-record-search.reader.ts",
  "repositories/accounting/drizzle-bid-invoice-books.reader.ts",
];

const FORBIDDEN = /xero|paymentExternalRef|payment_external_ref|onlineInvoiceUrl|invoiceUrl/i;

describe("buyer invoice readers read no Xero field", () => {
  it.each(FILES)("%s", (file) => {
    expect(FORBIDDEN.test(readFileSync(join(src, file), "utf8"))).toBe(false);
  });
});
