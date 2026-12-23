import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { payout } from "./schema/payouts.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0428_payout_bill_dates";
const migration = read(`${TAG}.sql`);
const rollback = read("0428_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const statements = migration.replace(/--.*$/gm, "");

describe("migration 0428 payout bill dates", () => {
  it("is journalled once, after the entry before it, and the rollback clears its ledger row", () => {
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

  it("only adds columns and checks, and waits briefly for locks", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    expect(statements).not.toMatch(/\b(DELETE|DROP TABLE|TRUNCATE)\b/i);
    // The one update dates an open payout with no live bill by its freeze day.
    expect(statements.match(/\bUPDATE\b/gi)).toHaveLength(1);
    for (const column of ["frozen_at", "bill_at_creation", "bill_version"]) {
      expect(statements).toContain(`ADD COLUMN IF NOT EXISTS "${column}"`);
    }
  });

  it("defaults bill_at_creation to true, which is what every payout the previous release inserts is", () => {
    expect(statements).toMatch(/"bill_at_creation" boolean DEFAULT true NOT NULL/);
  });

  it("adds each check NOT VALID and validates it after, in the same migration", () => {
    for (const name of ["payout_bill_version_check", "payout_frozen_at_check"]) {
      expect(statements).toMatch(new RegExp(`ADD CONSTRAINT "${name}" CHECK .* NOT VALID;`));
      expect(statements).toContain(`VALIDATE CONSTRAINT "${name}"`);
    }
  });

  it("matches the Drizzle schema", () => {
    const config = getTableConfig(payout);
    const columns = config.columns.map((c) => c.name);
    expect(columns).toEqual(
      expect.arrayContaining(["frozen_at", "bill_at_creation", "bill_version"]),
    );
    const checks = config.checks.map((c) => c.name);
    expect(checks).toEqual(
      expect.arrayContaining(["payout_bill_version_check", "payout_frozen_at_check"]),
    );
  });

  it("rolls back only while no payout is billed by a later version or its freeze day", () => {
    expect(rollback).toContain(
      '"bill_version" > 1 OR (NOT "bill_at_creation" AND "frozen_at" IS NOT NULL)',
    );
    expect(rollback).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
  });
});
