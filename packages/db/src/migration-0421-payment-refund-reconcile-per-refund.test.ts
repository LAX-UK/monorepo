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

  it("only adds the two per-refund indexes: the old one-row-per-payment key stays for the running release", () => {
    const statements = migration.replace(/--.*$/gm, "");
    expect(statements).not.toMatch(/\bDROP\b/);
    expect(statements).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "payment_refund_reconcile_payment_refund_uidx"[^;]*\("payment_id","stripe_refund_id"\) WHERE "stripe_refund_id" IS NOT NULL/,
    );
    expect(statements).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "payment_refund_reconcile_payment_no_refund_uidx"[^;]*\("payment_id"\) WHERE "stripe_refund_id" IS NULL/,
    );
    expect(statements).not.toMatch(/\bUPDATE\b|\bDELETE\b|\bDROP TABLE\b/);
  });

  it("waits at most 5s for the table lock", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
  });

  it("rolls back by copying the rows it removes first, and keeps the unreconciled one", () => {
    const backup = rollback.indexOf('INSERT INTO "payment_refund_reconcile_0421_removed"');
    const dropIndexes = rollback.indexOf("DROP INDEX IF EXISTS");
    const restore = rollback.indexOf("ADD CONSTRAINT");
    expect(backup).toBeGreaterThan(-1);
    expect(dropIndexes).toBeGreaterThan(backup);
    expect(restore).toBeGreaterThan(dropIndexes);
    expect(rollback).toMatch(
      /ORDER BY \("reconciled_at" IS NULL\) DESC, "updated_at" DESC, "id" DESC/,
    );
    expect(rollback).toMatch(/SET LOCAL lock_timeout = '5s'/);
  });
});
