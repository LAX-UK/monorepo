import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0420_atg_saleroom_link";
const migration = read(`${TAG}.sql`);
const rollback = read("0420_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0420 ATG the-saleroom link", () => {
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

  it("adds one nullable text column, so existing sales show no link", () => {
    const statements = migration.replace(/--.*$/gm, "");
    expect(statements).toMatch(
      /ALTER TABLE "atg_auction_link" ADD COLUMN IF NOT EXISTS "saleroom_url" text;/,
    );
    expect(statements).not.toMatch(/NOT NULL|\bUPDATE\b|\bDELETE\b|\bDROP\b/);
  });

  it("rolls back by dropping the column", () => {
    expect(rollback).toContain(
      'ALTER TABLE "atg_auction_link" DROP COLUMN IF EXISTS "saleroom_url";',
    );
  });
});
