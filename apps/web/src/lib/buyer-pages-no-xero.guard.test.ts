import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * No Xero field is read by any buyer page. The buyer's invoice (number and document) comes from
 * LAX's Books copy, or LAX's own invoice while Books is not live, and from nothing else. This reads
 * the source of everything in this app that feeds a buyer page with invoice facts and fails on any
 * Xero field, column or link. (The API and persistence halves live in their own packages, so each
 * guard is hashed with the code it reads.)
 */
const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..");

/** Single files that feed a buyer page with invoice facts. */
const BUYER_FILES = [
  "lib/data/view-models/dashboard-payments.vm.ts",
  "lib/data/http/payments.schema.ts",
];

/** Buyer-only folders: every source file in them is checked (there is no components/buying here). */
const BUYER_DIRS = [
  "app/(client)",
  "lib/buyer-account",
  "lib/workspace",
  "lib/purchases",
  "lib/dashboard",
  "components/workspace",
  "components/dashboard",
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
    ...BUYER_FILES.map((f) => join(src, f)),
    ...BUYER_DIRS.flatMap((d) => sourceFilesIn(join(src, d))),
  ];

  it("finds the files it guards", () => {
    for (const f of BUYER_FILES) expect(existsSync(join(src, f)), f).toBe(true);
    for (const d of BUYER_DIRS) expect(sourceFilesIn(join(src, d)).length, d).toBeGreaterThan(0);
  });

  it("names no Xero field, column or link in any of them", () => {
    const offenders = files.filter((f) => FORBIDDEN.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => relative(src, f))).toEqual([]);
  });
});
