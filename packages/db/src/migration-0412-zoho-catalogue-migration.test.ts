import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  API_DENY_TABLES,
  SHOP_ARTWORK_REGISTER_READ_TABLES,
  WORKER_DENY_TABLES,
  WORKER_SHOP_PRINT_CATALOGUE_MIGRATION_READ_COLUMNS,
  WORKER_ZOHO_CATALOGUE_MIGRATION_TABLES,
  WORKER_ZOHO_CATALOGUE_SYNC_PURGE_TABLES,
} from "./migrate-roles.js";
import {
  zohoCatalogueCutoverWorker,
  zohoCatalogueMigrationJournal,
  zohoCatalogueMigrationOutcome,
  zohoCatalogueMigrationRun,
} from "./schema/zoho-catalogue-migration.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0412_zoho_catalogue_migration";
const migration = read(`${TAG}.sql`);
const rollback = read("0412_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
/** The classes of design 4.2 (`MIGRATION_CLASSES` in @auction/artwork-register-contracts). */
const MIGRATION_CLASSES = [
  "matched",
  "matched_fill",
  "matched_open_convert",
  "matched_differs",
  "lax_only",
  "zoho_only",
  "ambiguous",
  "blocked",
];
const TABLES = [
  "zoho_catalogue_migration_run",
  "zoho_catalogue_migration_outcome",
  "zoho_catalogue_migration_journal",
  "zoho_catalogue_cutover_worker",
];

describe("migration 0412 Zoho catalogue migration report", () => {
  it("is journalled once, last, right after the previous migration, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBe(journal.entries.length - 1);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index - 1]?.tag).toBe("0411_zoho_catalogue_sync");
    expect(journal.entries[index]?.idx).toBe((journal.entries[index - 1]?.idx ?? 0) + 1);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
  });

  it("only adds its four tables, which start empty", () => {
    for (const table of TABLES)
      expect(migration).toContain(`CREATE TABLE IF NOT EXISTS "${table}"`);
    expect(migration).not.toMatch(/\bINSERT\b|\bDROP\b|\bALTER TABLE\b|\bUPDATE\b|\bDELETE\b/);
  });

  it("creates every column the schema declares", () => {
    for (const table of [
      zohoCatalogueMigrationRun,
      zohoCatalogueMigrationOutcome,
      zohoCatalogueMigrationJournal,
      zohoCatalogueCutoverWorker,
    ]) {
      for (const column of Object.values(getTableColumns(table))) {
        expect(migration).toContain(`"${column.name}"`);
      }
    }
  });

  it("allows exactly the migration classes of the design and the four script steps", () => {
    const classes = MIGRATION_CLASSES.map((c) => `'${c}'`);
    for (const c of classes) expect(migration).toContain(c);
    expect(migration.match(/'matched[a-z_]*'/g)?.length).toBe(4);
    expect(migration).toContain(
      `"step" IN ('migrate_dry_run', 'migrate_apply', 'revert_dry_run', 'revert_apply')`,
    );
    expect(migration).toContain('"zoho_catalogue_migration_outcome_run_subject_uid"');
  });

  it("journals one row per run, listing, target and field, planned before written or failed", () => {
    expect(migration).toContain('"zoho_catalogue_migration_journal_run_field_uid"');
    expect(migration).toContain(`"state" IN ('planned', 'written', 'failed')`);
    expect(migration).toContain(`"target_kind" IN ('print_run', 'ledger')`);
    // A ledger is always journalled by its mirror key; only a record being created has no id yet.
    expect(migration).toContain(`"target_kind" <> 'ledger' OR "target_ref" IS NOT NULL`);
  });

  it("records the running worker's print group mode, the cut-over's shadow included", () => {
    expect(migration).toContain(`"group_mode" IN ('off', 'dry_run', 'shadow', 'live')`);
    expect(migration).toContain(`"catalogue_mode" IN ('off', 'dry_run', 'live')`);
  });

  it("lets only the worker keep it, never delete from it, and keeps LAX Admin and the Bid API out", () => {
    expect([...WORKER_ZOHO_CATALOGUE_MIGRATION_TABLES].sort()).toEqual([...TABLES].sort());
    for (const table of TABLES) {
      expect([...WORKER_DENY_TABLES]).not.toContain(table);
      expect([...WORKER_ZOHO_CATALOGUE_SYNC_PURGE_TABLES]).not.toContain(table);
      expect([...API_DENY_TABLES]).toContain(table);
      expect([...SHOP_ARTWORK_REGISTER_READ_TABLES]).not.toContain(table);
    }
  });

  it("reads the listing's proofs and offered frames by column only, never a price or a whole table", () => {
    const columns = Object.fromEntries(WORKER_SHOP_PRINT_CATALOGUE_MIGRATION_READ_COLUMNS);
    expect(Object.keys(columns).sort()).toEqual([
      "shop_artwork",
      "shop_framing_edition_offer",
      "shop_framing_option",
    ]);
    expect(columns.shop_framing_option).not.toContain("name");
    expect(columns.shop_framing_edition_offer).not.toContain("price_override_pence");
    for (const table of Object.keys(columns)) expect([...WORKER_DENY_TABLES]).toContain(table);
  });

  it("is undone by dropping only its tables and its migration-history row", () => {
    for (const table of TABLES) expect(rollback).toContain(`DROP TABLE IF EXISTS "${table}"`);
    expect(rollback.match(/DROP TABLE/g)).toHaveLength(TABLES.length);
    const when = journal.entries.find((e) => e.tag === TAG)?.when;
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${when};`,
    );
    expect(rollback).toMatch(/^BEGIN;/m);
    expect(rollback).toMatch(/COMMIT;/);
  });
});
