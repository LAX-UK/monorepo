import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0421_payment_refund_reconcile_per_refund";
const migration = read(`${TAG}.sql`);
const rollback = read("0421_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0421 payment refund reconcile per refund", () => {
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

  it("replaces the one-row-per-payment key with one per payment and refund, and changes no row", () => {
    const statements = migration.replace(/--.*$/gm, "");
    expect(statements).toMatch(
      /DROP CONSTRAINT IF EXISTS "payment_refund_reconcile_payment_id_unique"/,
    );
    expect(statements).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "payment_refund_reconcile_payment_refund_uidx"[^;]*\("payment_id","stripe_refund_id"\) WHERE "stripe_refund_id" IS NOT NULL/,
    );
    expect(statements).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "payment_refund_reconcile_payment_no_refund_uidx"[^;]*\("payment_id"\) WHERE "stripe_refund_id" IS NULL/,
    );
    expect(statements).not.toMatch(/\bUPDATE\b|\bDELETE\b|\bDROP TABLE\b/);
  });

  it("rolls back by keeping the newest row per payment before the old key returns", () => {
    const dedupe = rollback.indexOf('DELETE FROM "payment_refund_reconcile"');
    const dropIndexes = rollback.indexOf("DROP INDEX IF EXISTS");
    const restore = rollback.indexOf("ADD CONSTRAINT");
    expect(dedupe).toBeGreaterThan(-1);
    expect(dropIndexes).toBeGreaterThan(dedupe);
    expect(restore).toBeGreaterThan(dropIndexes);
  });
});
