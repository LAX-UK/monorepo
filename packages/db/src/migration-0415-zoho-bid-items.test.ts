import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { WORKER_BID_ITEM_CONSIGNOR_READ_COLUMNS, WORKER_DENY_TABLES } from "./migrate-roles.js";
import { artworkRegister } from "./schema/artwork-register.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0415_zoho_bid_items";
const migration = read(`${TAG}.sql`);
const rollback = read("0415_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const NEW_COLUMNS = [
  "item_type",
  "category_details",
  "proposed_consignor",
  "restricted_material",
  "restricted_material_cleared",
  "restricted_material_cleared_by",
  "restricted_material_cleared_at",
];

describe("migration 0415 Zoho Bid items", () => {
  it("is journalled once, after the one before it, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index]?.idx).toBe((journal.entries[index - 1]?.idx ?? 0) + 1);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
  });

  it("is additive: columns with a default or nullable, wider checks, and no data written", () => {
    const statements = migration.replace(/--.*$/gm, "");
    expect(statements).not.toMatch(/\bINSERT\b|\bUPDATE\b|\bDELETE\b|DROP TABLE|DROP COLUMN/);
    expect(migration).toContain(`"item_type" text DEFAULT 'artwork' NOT NULL`);
    for (const column of NEW_COLUMNS) {
      expect(migration).toContain(`ADD COLUMN IF NOT EXISTS "${column}"`);
    }
  });

  it("accepts LAX-OBJ stock codes for objects only", () => {
    expect(migration).toContain(
      `'^LAX-(ORI|PRI|PRT|OBJ)-[A-Z0-9]{1,6}-[A-Z0-9]{1,6}-[0-9]{2}-[0-9]{4}$'`,
    );
    expect(migration).toContain(`(("kind" = 'object') = ("stock_code" LIKE 'LAX-OBJ-%'))`);
    expect(rollback).toContain(
      `'^LAX-(ORI|PRI|PRT)-[A-Z0-9]{1,6}-[A-Z0-9]{1,6}-[0-9]{2}-[0-9]{4}$'`,
    );
  });

  it("adds the object kind, and ties the item type and the Bid item facts to it", () => {
    expect(migration).toContain(`CHECK ("kind" IN ('original', 'print', 'object'))`);
    expect(migration).toContain(`("kind" = 'object') = ("item_type" <> 'artwork')`);
    expect(migration).toContain('"artwork_register_bid_item_check"');
  });

  it("only keeps a clearance for the value Zoho shows, with who and when", () => {
    expect(migration).toContain(
      `"restricted_material_cleared" IS NULL OR "restricted_material_cleared" = "restricted_material"`,
    );
    expect(migration).toContain(
      `("restricted_material_cleared" IS NULL) = ("restricted_material_cleared_by" IS NULL)`,
    );
  });

  it("lets a hold wait for the clearance", () => {
    expect(migration).toContain(
      `"waits_for" IN ('zoho_edit', 'basket_closed', 'original_in_register', 'reservation_done', 'restricted_material_cleared')`,
    );
  });

  it("declares every new column in the schema", () => {
    const names = Object.values(getTableColumns(artworkRegister)).map((c) => c.name);
    for (const column of NEW_COLUMNS) expect(names).toContain(column);
  });

  it("lets the worker read who consigned an item by column only", () => {
    const columns = Object.fromEntries(WORKER_BID_ITEM_CONSIGNOR_READ_COLUMNS);
    expect(columns.artwork_consignor_link).toEqual([
      "register_id",
      "consignor",
      "party_id",
      "set_at",
    ]);
    expect([...WORKER_DENY_TABLES]).not.toContain("artwork_consignor_link");
  });

  it("is undone only while no Bid item is registered, and drops what it added", () => {
    expect(rollback).toMatch(
      /IF EXISTS \(SELECT 1 FROM "artwork_register" WHERE "kind" = 'object'\)/,
    );
    for (const column of NEW_COLUMNS) {
      expect(rollback).toContain(`DROP COLUMN IF EXISTS "${column}"`);
    }
    expect(rollback).toContain(`CHECK ("kind" IN ('original', 'print'))`);
    const when = journal.entries.find((e) => e.tag === TAG)?.when;
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${when};`,
    );
    expect(rollback).toMatch(/^BEGIN;/m);
    expect(rollback).toMatch(/COMMIT;/);
  });
});
