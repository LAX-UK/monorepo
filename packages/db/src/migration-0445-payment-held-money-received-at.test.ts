import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { payment } from "./schema/payments.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0445_payment_held_money_received_at";
/** The statements only: comments are prose and may name any word. */
const migration = read(`${TAG}.sql`)
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("--"))
  .join("\n");
const rollback = read("0445_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0445 payment held money received at", () => {
  it("is journalled once, after the entry before it", () => {
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[index];
    const previous = journal.entries[index - 1];
    expect(entry?.when).toBe(1816689600000);
    expect(entry?.idx).toBeGreaterThan(previous?.idx ?? Number.POSITIVE_INFINITY);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
  });

  it("adds one nullable column with a lock timeout and changes no existing row", () => {
    expect(migration).toMatch(/SET LOCAL lock_timeout/);
    expect(migration).not.toMatch(/\b(DROP|TRUNCATE|UPDATE|DELETE|INSERT)\b/);
    expect(migration).toContain(
      'ALTER TABLE "payment" ADD COLUMN IF NOT EXISTS "held_money_received_at" timestamp with time zone;',
    );
    expect(migration).not.toMatch(/NOT NULL|DEFAULT/);
  });

  it("is mirrored by the schema as a nullable column", () => {
    const column = getTableColumns(payment).heldMoneyReceivedAt;
    expect(column.name).toBe("held_money_received_at");
    expect(column.notNull).toBe(false);
  });

  it("rolls back by dropping the column and its ledger row", () => {
    expect(rollback).toContain('DROP COLUMN IF EXISTS "held_money_received_at"');
    expect(rollback).toContain("created_at = 1816689600000");
    expect(rollback).not.toMatch(/DROP TABLE/);
  });
});
