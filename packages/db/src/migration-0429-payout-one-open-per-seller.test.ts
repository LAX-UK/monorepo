import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { payout } from "./schema/payouts.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0429_payout_one_open_per_seller";
const migration = read(`${TAG}.sql`);
const rollback = read("0429_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const statements = migration.replace(/--.*$/gm, "");

describe("migration 0429 one open payout per seller", () => {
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

  it("waits briefly for locks and creates the index only where no seller has two open payouts", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    expect(statements).toMatch(
      /IF EXISTS \(\s*SELECT 1 FROM "payout" WHERE "status" = 'scheduled'/,
    );
    expect(statements).toContain("HAVING count(*) > 1");
    expect(statements).toContain("RAISE NOTICE");
    expect(statements).not.toMatch(/RAISE EXCEPTION/);
    expect(statements).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS "payout_one_open_per_seller_uidx"',
    );
  });

  it("is the index the Drizzle schema declares", () => {
    const config = getTableConfig(payout);
    const index = config.indexes.find((i) => i.config.name === "payout_one_open_per_seller_uidx");
    expect(index?.config.unique).toBe(true);
    expect(index?.config.columns.map((c) => (c as { name: string }).name)).toEqual([
      "legal_entity_id",
    ]);
  });
});
