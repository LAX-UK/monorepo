import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0422_payment_refund_reconcile_drop_old_key";
const migration = read(`${TAG}.sql`);
const rollback = read("0422_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0422 payment refund reconcile drop old key", () => {
  it("is journalled after 0421, and the rollback clears its ledger row", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(previous?.tag).toBe("0421_payment_refund_reconcile_per_refund");
    expect(entry?.idx).toBe((previous?.idx ?? 0) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${entry?.when};`,
    );
  });

  it("only drops the old key, after a short lock wait", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    const statements = migration.replace(/--.*$/gm, "");
    expect(statements).toMatch(
      /DROP CONSTRAINT IF EXISTS "payment_refund_reconcile_payment_id_unique"/,
    );
    expect(statements).not.toMatch(/\bUPDATE\b|\bDELETE\b|\bDROP TABLE\b|\bDROP INDEX\b/);
  });

  it("rolls back by keeping the unreconciled row, copying the rest, then restoring the key", () => {
    const backup = rollback.indexOf('INSERT INTO "payment_refund_reconcile_0422_removed"');
    const restore = rollback.indexOf("ADD CONSTRAINT");
    expect(backup).toBeGreaterThan(-1);
    expect(restore).toBeGreaterThan(backup);
    expect(rollback).toMatch(
      /ORDER BY \("reconciled_at" IS NULL\) DESC, "updated_at" DESC, "id" DESC/,
    );
  });
});
