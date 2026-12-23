import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0415_artwork_code_registry_append_only";
const migration = read(`${TAG}.sql`);
const rollback = read("0415_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const TABLES = [
  "artwork_code_registry_artist",
  "artwork_code_registry_collection",
  "artwork_code_registry_maker",
];

describe("migration 0415 code registries append-only", () => {
  it("is journalled after the entry before it, and the rollback clears its ledger row", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(entry?.idx).toBe((previous?.idx ?? 0) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${entry?.when};`,
    );
  });

  it("refuses UPDATE, DELETE and TRUNCATE on every registry, and the rollback drops each guard", () => {
    for (const table of TABLES) {
      expect(migration).toContain(`BEFORE UPDATE OR DELETE ON "${table}"`);
      expect(migration).toContain(`BEFORE TRUNCATE ON "${table}"`);
      expect(rollback).toContain(`DROP TRIGGER IF EXISTS "${table}_append_only" ON "${table}"`);
      expect(rollback).toContain(`DROP TRIGGER IF EXISTS "${table}_no_truncate" ON "${table}"`);
    }
    expect(migration).not.toMatch(/BEFORE INSERT/);
    expect(rollback).toContain("DROP FUNCTION IF EXISTS artwork_code_registry_append_only();");
    // The rollback keeps every code.
    expect(rollback).not.toMatch(/DROP TABLE|DELETE FROM "artwork_code_registry/);
  });
});
