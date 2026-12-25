import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const statements = (sql: string) => sql.replace(/^--.*$/gm, "");
const migration = statements(read("0446_bid_invoice_follows_invoice.sql"));
const rollback = statements(read("0446_rollback.sql"));
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const TAG = "0446_bid_invoice_follows_invoice";

describe("migration 0446 bid_invoice.follows_invoice_id", () => {
  it("is journalled right after 0445, in a journal that stays ordered", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(previous?.tag).toBe("0445_payment_held_money_received_at");
    expect(entry?.idx).toBe((previous?.idx ?? Number.NaN) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(new Set(journal.entries.map((e) => e.idx)).size).toBe(journal.entries.length);
    expect(new Set(journal.entries.map((e) => e.when)).size).toBe(journal.entries.length);
  });

  it("only adds a nullable column, a self-check and a partial unique index, with no grant", () => {
    expect(migration.indexOf("SET LOCAL lock_timeout")).toBeLessThan(migration.indexOf("ALTER"));
    expect(migration).toMatch(
      /ADD COLUMN IF NOT EXISTS "follows_invoice_id" uuid REFERENCES "bid_invoice"\("id"\) ON DELETE RESTRICT/,
    );
    expect(migration).not.toMatch(/DEFAULT|GRANT|DROP|UPDATE|INSERT|DELETE FROM/);
    expect(migration).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "bid_invoice_follows_invoice_uidx"\s+ON "bid_invoice" \("follows_invoice_id"\)\s+WHERE "follows_invoice_id" IS NOT NULL/,
    );
    expect(migration).toContain('"follows_invoice_id" <> "id"');
  });

  it("rolls back what it added and removes its own ledger row", () => {
    expect(rollback).toContain('DROP INDEX IF EXISTS "bid_invoice_follows_invoice_uidx"');
    expect(rollback).toContain('DROP CONSTRAINT IF EXISTS "bid_invoice_follows_not_self_check"');
    expect(rollback).toContain('DROP COLUMN IF EXISTS "follows_invoice_id"');
    expect(rollback.match(/DELETE FROM/g)).toHaveLength(1);
    const when = journal.entries.find((e) => e.tag === TAG)?.when;
    expect(rollback).toContain(`created_at = ${when}`);
  });
});
