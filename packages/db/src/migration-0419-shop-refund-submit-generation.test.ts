import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0419_shop_refund_submit_generation";
const migration = read(`${TAG}.sql`);
const rollback = read("0419_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0419 shop refund submit generation", () => {
  it("is journalled after the entry before it, and the rollback clears its ledger row", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(entry?.idx).toBe((previous?.idx ?? 0) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${entry?.when};`,
    );
  });

  it("adds one non-null column that starts at 0 so existing refunds keep their idempotency key", () => {
    const statements = migration.replace(/--.*$/gm, "");
    expect(statements).toMatch(
      /ADD COLUMN IF NOT EXISTS "submit_generation" integer DEFAULT 0 NOT NULL/,
    );
    expect(statements).not.toMatch(/\bUPDATE\b|\bDELETE\b|\bDROP\b/);
  });

  it("rolls back by dropping the check and then the column", () => {
    const check = rollback.indexOf("DROP CONSTRAINT IF EXISTS");
    const column = rollback.indexOf("DROP COLUMN IF EXISTS");
    expect(check).toBeGreaterThan(-1);
    expect(column).toBeGreaterThan(check);
  });
});
