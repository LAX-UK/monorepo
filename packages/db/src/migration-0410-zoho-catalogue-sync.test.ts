import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  API_DENY_TABLES,
  SHOP_ARTWORK_REGISTER_READ_TABLES,
  WORKER_DENY_TABLES,
  WORKER_SHOP_PRINT_CATALOGUE_READ_COLUMNS,
  WORKER_ZOHO_CATALOGUE_SYNC_TABLES,
} from "./migrate-roles.js";
import {
  zohoCatalogueSyncOutcome,
  zohoCatalogueSyncRun,
  zohoCatalogueSyncState,
} from "./schema/zoho-catalogue-sync.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0410_zoho_catalogue_sync";
const migration = read(`${TAG}.sql`);
const rollback = read("0410_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const TABLES = [
  "zoho_catalogue_sync_state",
  "zoho_catalogue_sync_outcome",
  "zoho_catalogue_sync_run",
];

describe("migration 0410 Zoho catalogue sync", () => {
  it("is journalled once, right after the previous migration, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index]?.idx).toBe((journal.entries[index - 1]?.idx ?? 0) + 1);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
  });

  it("only adds three tables that start empty", () => {
    for (const table of TABLES)
      expect(migration).toContain(`CREATE TABLE IF NOT EXISTS "${table}"`);
    expect(migration).not.toMatch(/\bINSERT\b|\bDROP\b|\bALTER TABLE\b|\bUPDATE\b|\bDELETE\b/);
  });

  it("creates every column the schema declares", () => {
    for (const table of [zohoCatalogueSyncState, zohoCatalogueSyncOutcome, zohoCatalogueSyncRun]) {
      for (const column of Object.values(getTableColumns(table))) {
        expect(migration).toContain(`"${column.name}"`);
      }
    }
  });

  it("allows only the dry run mode, the two modules and the outcomes the sync reports", () => {
    expect(migration).toContain(`CHECK ("mode" IN ('dry_run'))`);
    expect(migration).toContain(`CHECK ("module" IN ('Products', 'Print_Products'))`);
    expect(migration).toContain(
      `"outcome" IN ('create', 'update', 'unchanged', 'hold', 'skipped', 'stale')`,
    );
    expect(migration).toContain('"zoho_catalogue_sync_outcome_run_record_uid"');
  });

  it("lets the worker keep it, LAX Admin read the report, and keeps the Bid API out", () => {
    expect([...WORKER_ZOHO_CATALOGUE_SYNC_TABLES].sort()).toEqual([...TABLES].sort());
    for (const table of TABLES) {
      expect([...WORKER_DENY_TABLES]).not.toContain(table);
      expect([...API_DENY_TABLES]).toContain(table);
    }
    expect([...SHOP_ARTWORK_REGISTER_READ_TABLES]).toEqual(
      expect.arrayContaining(["zoho_catalogue_sync_outcome", "zoho_catalogue_sync_run"]),
    );
    expect([...SHOP_ARTWORK_REGISTER_READ_TABLES]).not.toContain("zoho_catalogue_sync_state");
  });

  it("reads a print listing's price and floor by column only, never a whole Shop table", () => {
    const columns = Object.fromEntries(WORKER_SHOP_PRINT_CATALOGUE_READ_COLUMNS);
    expect(Object.keys(columns)).toEqual(["shop_artwork"]);
    expect(columns.shop_artwork).toEqual(
      expect.arrayContaining([
        "print_price_pence",
        "print_price_floor_pence",
        "run_size",
        "alloc_buyer",
      ]),
    );
    for (const personal of ["description", "import_key", "artist_id"]) {
      expect(columns.shop_artwork).not.toContain(personal);
    }
    expect([...WORKER_DENY_TABLES]).toContain("shop_artwork");
  });

  it("is undone by dropping only its tables and its migration-history row", () => {
    for (const table of TABLES) expect(rollback).toContain(`DROP TABLE IF EXISTS "${table}"`);
    expect(rollback.match(/DROP TABLE/g)).toHaveLength(3);
    expect(rollback).toContain(
      "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1813665600000;",
    );
    expect(rollback).toMatch(/^BEGIN;/m);
    expect(rollback).toMatch(/COMMIT;/);
  });
});
