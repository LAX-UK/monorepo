import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  API_DENY_TABLES,
  SHOP_ARTWORK_REGISTER_READ_TABLES,
  WORKER_CODE_REGISTRY_TABLES,
  WORKER_DENY_TABLES,
  WORKER_SHOP_PRINT_CATALOGUE_READ_COLUMNS,
  WORKER_ZOHO_CATALOGUE_HOLD_TABLES,
  WORKER_ZOHO_CATALOGUE_SYNC_PURGE_TABLES,
} from "./migrate-roles.js";
import {
  artworkCodeRegistryArtist,
  artworkCodeRegistryCollection,
  artworkCodeRegistryMaker,
  zohoCatalogueHold,
} from "./schema/zoho-catalogue-hold.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0413_zoho_catalogue_flip";
const migration = read(`${TAG}.sql`);
const rollback = read("0413_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const TABLES = [
  "zoho_catalogue_hold",
  "artwork_code_registry_artist",
  "artwork_code_registry_collection",
  "artwork_code_registry_maker",
];
const SYNC_TABLES = [
  "zoho_catalogue_sync_state",
  "zoho_catalogue_sync_outcome",
  "zoho_catalogue_sync_run",
  "zoho_catalogue_sync_record",
];

describe("migration 0413 Zoho catalogue flip", () => {
  it("is journalled once, right after 0412, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index - 1]?.tag).toBe("0412_zoho_catalogue_migration");
    expect(journal.entries[index]?.idx).toBe((journal.entries[index - 1]?.idx ?? 0) + 1);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
  });

  it("is additive: new tables, one nullable column, wider checks, and no data written", () => {
    for (const table of TABLES)
      expect(migration).toContain(`CREATE TABLE IF NOT EXISTS "${table}"`);
    expect(migration).toContain(
      'ALTER TABLE "shop_artwork" ADD COLUMN IF NOT EXISTS "frames_offered" text[];',
    );
    const statements = migration.replace(/--.*$/gm, "").replace(/ON DELETE RESTRICT/g, "");
    expect(statements).not.toMatch(/\bINSERT\b|\bUPDATE\b|\bDELETE\b|DROP TABLE|DROP COLUMN/);
    expect(migration).not.toMatch(/frames_offered" text\[\] (NOT NULL|DEFAULT)/);
  });

  it("lets the catalogue sync record live passes as well as dry runs", () => {
    for (const table of SYNC_TABLES) {
      expect(migration).toContain(
        `ADD CONSTRAINT "${table}_mode_check" CHECK ("mode" IN ('dry_run', 'live'))`,
      );
    }
  });

  it("adds the copy-back steps of the revert after the flip", () => {
    expect(
      migration.match(
        /'migrate_dry_run', 'migrate_apply', 'revert_dry_run', 'revert_apply', 'copy_back_dry_run', 'copy_back_apply'/g,
      ),
    ).toHaveLength(2);
  });

  it("creates every column the schema declares", () => {
    for (const table of [
      zohoCatalogueHold,
      artworkCodeRegistryArtist,
      artworkCodeRegistryCollection,
      artworkCodeRegistryMaker,
    ]) {
      for (const column of Object.values(getTableColumns(table))) {
        expect(migration).toContain(`"${column.name}"`);
      }
    }
  });

  it("keeps one open hold per record, field, reason and value, and the waits-for of the contracts", () => {
    expect(migration).toContain('"zoho_catalogue_hold_open_uid"');
    expect(migration).toMatch(/"hold_key"\) WHERE "closed_at" IS NULL/);
    expect(migration).toContain(
      `"waits_for" IN ('zoho_edit', 'basket_closed', 'original_in_register', 'reservation_done')`,
    );
  });

  it("checks registry codes with the owners' patterns and reserves GEN", () => {
    expect(migration).toContain(`"code" ~ '^[A-Z]{2,3}$'`);
    expect(migration.match(/"code" ~ '\^\[A-Z0-9\]\{2,4\}\$'/g)?.length).toBe(2);
    expect(migration).toContain(`"code" <> 'GEN'`);
  });

  it("lets the worker keep holds and only append to the registries; LAX Admin reads; the Bid API is out", () => {
    expect([...WORKER_ZOHO_CATALOGUE_HOLD_TABLES]).toEqual(["zoho_catalogue_hold"]);
    expect([...WORKER_CODE_REGISTRY_TABLES].sort()).toEqual([
      "artwork_code_registry_artist",
      "artwork_code_registry_collection",
      "artwork_code_registry_maker",
    ]);
    for (const table of TABLES) {
      expect([...WORKER_DENY_TABLES]).not.toContain(table);
      expect([...WORKER_ZOHO_CATALOGUE_SYNC_PURGE_TABLES]).not.toContain(table);
      expect([...API_DENY_TABLES]).toContain(table);
      expect([...SHOP_ARTWORK_REGISTER_READ_TABLES]).toContain(table);
    }
  });

  it("lets the worker read the frames Zoho offers by column only", () => {
    const columns = Object.fromEntries(WORKER_SHOP_PRINT_CATALOGUE_READ_COLUMNS);
    expect(columns.shop_artwork).toContain("frames_offered");
    expect([...WORKER_DENY_TABLES]).toContain("shop_artwork");
  });

  it("is undone by dropping what it added, the live reports and its migration-history row", () => {
    for (const table of TABLES) expect(rollback).toContain(`DROP TABLE IF EXISTS "${table}"`);
    expect(rollback.match(/DROP TABLE/g)).toHaveLength(TABLES.length);
    expect(rollback).toContain('ALTER TABLE "shop_artwork" DROP COLUMN IF EXISTS "frames_offered"');
    for (const table of SYNC_TABLES) {
      expect(rollback).toContain(`DELETE FROM "${table}" WHERE "mode" = 'live';`);
      expect(rollback).toContain(
        `ADD CONSTRAINT "${table}_mode_check" CHECK ("mode" IN ('dry_run'))`,
      );
    }
    const when = journal.entries.find((e) => e.tag === TAG)?.when;
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${when};`,
    );
    expect(rollback).toMatch(/^BEGIN;/m);
    expect(rollback).toMatch(/COMMIT;/);
  });
});
