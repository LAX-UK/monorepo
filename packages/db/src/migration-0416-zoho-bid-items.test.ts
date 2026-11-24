import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { WORKER_BID_ITEM_CONSIGNOR_READ_COLUMNS, WORKER_DENY_TABLES } from "./migrate-roles.js";
import { artworkRegister } from "./schema/artwork-register.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0416_zoho_bid_items";
const migration = read(`${TAG}.sql`);
const rollback = read("0416_rollback.sql");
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

describe("migration 0416 Zoho Bid items", () => {
  it("is journalled once, after the one before it, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index]?.idx).toBeGreaterThan(journal.entries[index - 1]?.idx ?? 0);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
  });

  it("sits after 0414 (#1689) and 0415 (#1693), which merge first: idx and `when` leave room for both", () => {
    const entry = journal.entries.find((e) => e.tag === TAG);
    // 0415_artwork_code_registry_append_only takes idx 406 and when 1814097600000; 0414_shop_gallery_sale
    // takes when 1814011200000. A later `when` keeps drizzle from skipping either once they land.
    expect(entry?.idx).toBeGreaterThan(406);
    expect(entry?.when).toBeGreaterThan(1814097600000);
    expect(entry?.when).toBeGreaterThan(1814011200000);
    for (const other of journal.entries.filter((e) => /^041[45]_/.test(e.tag))) {
      expect(other.idx).toBeLessThan(entry?.idx ?? 0);
      expect(other.when).toBeLessThan(entry?.when ?? 0);
    }
  });

  it("is additive: columns with a default or nullable, wider checks, and no data written", () => {
    const statements = migration
      .replace(/--.*$/gm, "")
      .replace(/INSERT INTO "category"[^;]*ON CONFLICT DO NOTHING;/, "");
    expect(statements).not.toMatch(/\bINSERT\b|\bUPDATE\b|\bDELETE\b|DROP TABLE|DROP COLUMN/);
    expect(migration).toContain(`"item_type" text DEFAULT 'artwork' NOT NULL`);
    for (const column of NEW_COLUMNS) {
      expect(migration).toContain(`ADD COLUMN IF NOT EXISTS "${column}"`);
    }
  });

  it("adds the default Bid object category, which only the seeds had (review finding 6)", () => {
    expect(migration).toMatch(
      /INSERT INTO "category" \("id", "name", "slug", "sort_order"\)\s+VALUES \('c1000016-0000-4000-8000-000000000016', 'Design & Decorative Arts', 'design-decorative-arts', 16\)\s+ON CONFLICT DO NOTHING;/,
    );
    expect(rollback).not.toMatch(/DELETE FROM "category"/);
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
