import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const statements = (sql: string) => sql.replace(/^--.*$/gm, "");
const migration = statements(read("0438_buyer_default_credit_note.sql"));
const rollback = statements(read("0438_rollback.sql"));
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const TAG = "0438_buyer_default_credit_note";

/** api_app's rule as a migration defines it; comments and the blank lines they leave do not count. */
const fn = (sql: string) => {
  const start = sql.indexOf('CREATE OR REPLACE FUNCTION "accounting_document_api_requeue_only"');
  return sql
    .slice(start, sql.indexOf("$fn$;", start) + 5)
    .replace(/^\s*--.*$/gm, "")
    .replace(/\n\s*\n/g, "\n");
};

const WITH_BUYER_DEFAULT =
  /IF OLD\."needs_review_reason" IN \('accounting_parked_buyer_default_treatment',\s*'accounting_parked_credited_invoice_cancelled'\)\s*OR /;
const WITHOUT_BUYER_DEFAULT =
  /IF OLD\."needs_review_reason" = 'accounting_parked_credited_invoice_cancelled'\s*OR /;

describe("migration 0438 buyer default by credit note", () => {
  it("is journalled right after 0437, in a journal that stays ordered", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(previous?.tag).toBe("0437_shop_refund_adjustment");
    expect(entry?.idx).toBe((previous?.idx ?? Number.NaN) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(new Set(journal.entries.map((e) => e.idx)).size).toBe(journal.entries.length);
    expect(new Set(journal.entries.map((e) => e.when)).size).toBe(journal.entries.length);
  });

  it("changes only api_app's rule: no table, column or grant", () => {
    expect(migration.indexOf("SET LOCAL lock_timeout = '5s'")).toBeLessThan(
      migration.indexOf("CREATE OR REPLACE FUNCTION"),
    );
    expect(migration).not.toMatch(/CREATE TABLE|ALTER TABLE|GRANT|DROP|UPDATE|INSERT/);
  });

  it("lifts the buyer default refusal and keeps 0394's function otherwise word for word", () => {
    const before = fn(statements(read("0394_books_payout_bills.sql")));
    expect(before).toMatch(WITH_BUYER_DEFAULT);
    expect(fn(migration)).toMatch(WITHOUT_BUYER_DEFAULT);
    expect(fn(migration)).not.toContain("accounting_parked_buyer_default_treatment");
    expect(fn(migration).replace(WITHOUT_BUYER_DEFAULT, "")).toBe(
      before.replace(WITH_BUYER_DEFAULT, ""),
    );
  });

  it("rolls back to 0394's function word for word and removes its own ledger row", () => {
    expect(fn(rollback)).toBe(fn(statements(read("0394_books_payout_bills.sql"))));
    expect(rollback).not.toMatch(/ALTER TABLE|DROP|UPDATE|INSERT/);
    expect(rollback.match(/DELETE FROM/g)).toHaveLength(1);
    const when = journal.entries.find((e) => e.tag === TAG)?.when;
    expect(rollback).toContain(`created_at = ${when}`);
  });
});
