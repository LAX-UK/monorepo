import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bidHomeSetting } from "./schema/bid-home-setting.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0409_bid_home_setting";
const migration = read(`${TAG}.sql`);
const rollback = read("0409_rollback.sql");
const migrateRoles = readFileSync(join(__dirname, "migrate-roles.ts"), "utf8");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0409 Bid home setting", () => {
  it("is journalled once, right after the previous migration, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index]?.idx).toBe((journal.entries[index - 1]?.idx ?? 0) + 1);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
  });

  it("only adds a table that starts empty, with a short lock timeout", () => {
    expect(migration).toMatch(/SET LOCAL lock_timeout = '5s'/);
    expect(migration).toMatch(/CREATE TABLE IF NOT EXISTS "bid_home_setting"/);
    expect(migration).not.toMatch(/\bINSERT\b|\bDROP\b|\bALTER TABLE\b|\bUPDATE\b|\bDELETE\b/);
    expect(migration).toContain('CONSTRAINT "bid_home_setting_value_length" CHECK');
  });

  it("creates every column the schema declares", () => {
    for (const column of Object.values(getTableColumns(bidHomeSetting))) {
      expect(migration).toContain(`"${column.name}"`);
    }
  });

  it("is left to the default grants: the Bid API reads and writes it, LAX Shop gets nothing", () => {
    expect(migrateRoles).not.toContain('"bid_home_setting"');
  });

  it("is undone by dropping only the table and its migration-history row", () => {
    expect(rollback).toMatch(/DROP TABLE IF EXISTS "bid_home_setting"/);
    expect(rollback.match(/DROP TABLE/g)).toHaveLength(1);
    expect(rollback).toContain(
      "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813579200000;",
    );
    expect(rollback).toMatch(/^BEGIN;/m);
    expect(rollback).toMatch(/COMMIT;/);
  });
});
