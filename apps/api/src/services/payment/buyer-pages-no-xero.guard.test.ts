import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * No Xero field is read by any buyer page. The buyer's invoice (number and document) comes from
 * LAX's Books copy, or LAX's own invoice while Books is not live. This reads the source of the API
 * files that feed a buyer page with invoice facts and fails on any Xero field, column or link. The
 * persistence readers and the web pages have their own guards beside the code they read.
 */
const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "../..");

/** Files that feed a buyer page with invoice facts. */
const BUYER_FILES = [
  "services/payment-me-presenter.ts",
  "services/payment/buyer-invoice-copies.ts",
  "services/payment/payment-buyer-ops.ts",
  "services/organisation-buying/purchase-invoice-books.service.ts",
  "services/lax-portfolio/bid-portfolio.adapter.ts",
];

/** Anything that names Xero, or the table that holds the Xero invoice link and number. */
const FORBIDDEN = /xero|paymentExternalRef|payment_external_ref|onlineInvoiceUrl|invoiceUrl/i;

describe("buyer pages read no Xero field", () => {
  const files = BUYER_FILES.map((f) => join(src, f));

  it("finds the files it guards", () => {
    for (const f of BUYER_FILES) expect(existsSync(join(src, f)), f).toBe(true);
  });

  it("names no Xero field, column or link in any of them", () => {
    const offenders = files.filter((f) => FORBIDDEN.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => relative(src, f))).toEqual([]);
  });
});
