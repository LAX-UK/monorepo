import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { WORKER_READ_TABLES } from "./migrate-roles.js";
import { marketingEnquiryLot } from "./schema/marketing-enquiry.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0435_lot_enquiry";
const migration = read(`${TAG}.sql`);
const rollback = read("0435_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0435 lot enquiry", () => {
  it("is journalled once, right after the previous migration, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index]?.idx).toBe((journal.entries[index - 1]?.idx ?? 0) + 1);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
    expect(journal.entries[index]?.when).toBe(1815825600000);
  });

  it("is additive: a short lock timeout, a table that starts empty, a wider intent check", () => {
    expect(migration).toMatch(/SET LOCAL lock_timeout = '5s'/);
    expect(migration).toMatch(/CREATE TABLE IF NOT EXISTS "marketing_enquiry_lot"/);
    expect(migration).toMatch(/'private_sale_buy', 'lot', 'buying'/);
    expect(migration).toMatch(/VALIDATE CONSTRAINT "marketing_enquiry_intent_check"/);
  });

  it("does not backfill: existing enquiries stay general (LE12)", () => {
    const statements = migration
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    expect(statements).not.toMatch(/\bINSERT\b|\bUPDATE\b|\bDELETE FROM\b|\bDROP (TABLE|COLUMN)\b/);
  });

  it("creates every column the schema declares", () => {
    for (const column of Object.values(getTableColumns(marketingEnquiryLot))) {
      expect(migration).toContain(`"${column.name}"`);
    }
  });

  it("keeps the snapshot when the lot is deleted, and drops it with its enquiry", () => {
    expect(migration).toContain('FOREIGN KEY ("lot_id") REFERENCES "lot"("id") ON DELETE set null');
    expect(migration).toContain(
      'FOREIGN KEY ("enquiry_id") REFERENCES "marketing_enquiry"("id") ON DELETE cascade',
    );
  });

  it("gives the worker read access, like the enquiry it belongs to", () => {
    expect([...WORKER_READ_TABLES]).toContain("marketing_enquiry");
    expect([...WORKER_READ_TABLES]).toContain("marketing_enquiry_lot");
  });

  it("is undone by dropping the table, restoring the check and removing its ledger row", () => {
    expect(rollback).toMatch(/DROP TABLE IF EXISTS "marketing_enquiry_lot"/);
    expect(rollback).toMatch(
      /UPDATE "marketing_enquiry" SET "intent" = 'general' WHERE "intent" = 'lot'/,
    );
    expect(rollback).not.toMatch(/'lot', 'buying'/);
    expect(rollback).toContain(
      "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815825600000;",
    );
    expect(rollback).toMatch(/^BEGIN;/m);
    expect(rollback).toMatch(/COMMIT;/);
  });
});
