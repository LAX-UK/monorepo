import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * No Xero field is read by any buyer page. The buyer's invoice (number and document) comes from
 * LAX's Books copy only. This reads the source of everything that feeds a buyer page with invoice
 * facts (the API presenter and its readers, the Bid portfolio and workspace search readers, the
 * buyer's web view models and components) and fails on any Xero field, column or link.
 */
const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "../../../../..");

/** Files that feed a buyer page with invoice facts. */
const BUYER_FILES = [
  "apps/api/src/services/payment-me-presenter.ts",
  "apps/api/src/services/payment/buyer-invoice-copies.ts",
  "apps/api/src/services/payment/payment-buyer-ops.ts",
  "apps/api/src/services/organisation-buying/purchase-invoice-books.service.ts",
  "apps/api/src/services/lax-portfolio/bid-portfolio.adapter.ts",
  "packages/persistence/src/lib/books-issued-invoice-number.ts",
  "packages/persistence/src/repositories/drizzle-bid-portfolio.reader.ts",
  "packages/persistence/src/repositories/drizzle-account-record-search.reader.ts",
  "packages/persistence/src/repositories/accounting/drizzle-bid-invoice-books.reader.ts",
  "apps/web/src/lib/data/view-models/dashboard-payments.vm.ts",
  "apps/web/src/lib/data/http/payments.schema.ts",
  "apps/web/src/lib/workspace/account-search.ts",
];

/** Buyer-only web folders: every source file in them is checked. */
const BUYER_WEB_DIRS = [
  "apps/web/src/components/dashboard",
  "apps/web/src/lib/purchases",
  "apps/web/src/lib/dashboard",
  "apps/web/src/app/(client)/purchases",
];

/** Anything that names Xero, or the table that holds the Xero invoice link and number. */
const FORBIDDEN = /xero|paymentExternalRef|payment_external_ref|onlineInvoiceUrl|invoiceUrl/i;

function sourceFilesIn(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFilesIn(path));
    else if (/\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.(ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

describe("buyer pages read no Xero field", () => {
  const files = [
    ...BUYER_FILES.map((f) => join(repo, f)),
    ...BUYER_WEB_DIRS.flatMap((d) => sourceFilesIn(join(repo, d))),
  ];

  it("finds the files it guards", () => {
    for (const f of BUYER_FILES) expect(existsSync(join(repo, f)), f).toBe(true);
    for (const d of BUYER_WEB_DIRS)
      expect(sourceFilesIn(join(repo, d)).length, d).toBeGreaterThan(0);
  });

  it("names no Xero field, column or link in any of them", () => {
    const offenders = files.filter((f) => FORBIDDEN.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => relative(repo, f))).toEqual([]);
  });
});
