import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { mediaAsset } from "./schema/media-assets.js";
import { shopMediaAsset } from "./schema/shop-commerce.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0434_media_dominant_colour";
const migration = read(`${TAG}.sql`);
const rollback = read("0434_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
/** The statements, without the explanatory comments. */
const statements = migration.replace(/^--.*$/gm, "");

describe("migration 0434 media dominant colour", () => {
  it("is journalled once, after the entry before it, and the rollback clears its ledger row", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(entry?.idx).toBeGreaterThan(previous?.idx ?? Number.POSITIVE_INFINITY);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${entry?.when};`,
    );
  });

  it("only adds an empty column and its check to each table, idempotently, under the lock timeout", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    expect(statements.match(/ADD COLUMN IF NOT EXISTS "dominant_hex" text;/g)).toHaveLength(2);
    expect(statements).not.toMatch(/\bNOT NULL\b/);
    expect(statements).not.toMatch(/^\s*(UPDATE|DELETE|INSERT|GRANT|REVOKE)\b/im);
    expect(statements.match(/DROP CONSTRAINT IF EXISTS/g)).toHaveLength(2);
    expect(statements.match(/VALIDATE CONSTRAINT/g)).toHaveLength(2);
    expect(statements).toContain(`"dominant_hex" ~ '^#[0-9a-f]{6}$'`);
  });

  it("the rollback drops what the migration added and is safe to run twice", () => {
    expect(rollback.match(/DROP COLUMN IF EXISTS "dominant_hex"/g)).toHaveLength(2);
    expect(rollback.match(/DROP CONSTRAINT IF EXISTS/g)).toHaveLength(2);
    expect(rollback).toMatch(/^BEGIN;$/m);
    expect(rollback).toMatch(/^COMMIT;$/m);
  });

  it("the schema declares the column and the same check on both tables", () => {
    for (const [table, name] of [
      [mediaAsset, "media_asset_dominant_hex_check"],
      [shopMediaAsset, "shop_media_asset_dominant_hex_check"],
    ] as const) {
      const config = getTableConfig(table);
      const column = config.columns.find((c) => c.name === "dominant_hex");
      expect(column?.notNull).toBe(false);
      expect(config.checks.map((c) => c.name)).toContain(name);
    }
  });
});
