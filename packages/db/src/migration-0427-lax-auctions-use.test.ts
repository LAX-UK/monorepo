import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  API_DENY_TABLES,
  API_READ_TABLES,
  LAX_AUCTIONS_USE_TABLES,
  WORKER_ANONYMISATION_DELETE_TABLES,
  WORKER_DENY_TABLES,
} from "./migrate-roles.js";
import { laxAuctionsUse } from "./schema/lax-auctions-use.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0427_lax_auctions_use";
const migration = read(`${TAG}.sql`);
const rollback = read("0427_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const statements = migration.replace(/--.*$/gm, "");

describe("migration 0427 lax auctions use", () => {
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

  it("only adds a table and its indexes, and waits briefly for locks", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    expect(statements).not.toMatch(/\b(DROP|UPDATE|DELETE|ALTER|REFERENCES)\b/i);
    expect(statements).toContain('CREATE TABLE IF NOT EXISTS "lax_auctions_use"');
  });

  it("has the three checks and the two partial indexes the Drizzle schema declares", () => {
    const config = getTableConfig(laxAuctionsUse);
    expect(config.checks.map((c) => c.name).sort()).toEqual([
      "lax_auctions_use_has_fact",
      "lax_auctions_use_sign_in_order",
      "lax_auctions_use_sign_ins_together",
    ]);
    expect(config.indexes.map((i) => i.config.name).sort()).toEqual([
      "lax_auctions_use_first_signed_in_idx",
      "lax_auctions_use_joined_idx",
    ]);
    for (const name of [
      ...config.checks.map((c) => c.name),
      ...config.indexes.map((i) => i.config.name),
    ]) {
      expect(migration, name).toContain(`"${name}"`);
    }
    expect(migration).toContain(
      'CHECK (("first_signed_in_at" IS NULL) = ("last_signed_in_at" IS NULL))',
    );
  });

  it("declares the same columns as the Drizzle schema, and only those", () => {
    const declared = Object.values(getTableColumns(laxAuctionsUse)).map((c) => c.name);
    expect(declared).toEqual([
      "subject_id",
      "joined_at",
      "first_signed_in_at",
      "last_signed_in_at",
      "created_at",
      "updated_at",
    ]);
    for (const name of declared) expect(migration, name).toContain(`"${name}"`);
  });

  it("refuses to drop a table that holds records, and is safe when 0427 never ran", () => {
    expect(rollback).toContain("to_regclass('public.lax_auctions_use') IS NOT NULL");
    expect(rollback).toContain("RAISE EXCEPTION");
    expect(rollback).toContain('DROP TABLE "lax_auctions_use"');
  });

  it("keeps the table off the deny and read-only lists and lets the worker delete it on erasure", () => {
    expect(getTableName(laxAuctionsUse)).toBe("lax_auctions_use");
    expect([...LAX_AUCTIONS_USE_TABLES]).toEqual(["lax_auctions_use"]);
    expect(API_DENY_TABLES as readonly string[]).not.toContain("lax_auctions_use");
    expect(API_READ_TABLES as readonly string[]).not.toContain("lax_auctions_use");
    expect(WORKER_DENY_TABLES as readonly string[]).not.toContain("lax_auctions_use");
    expect(WORKER_ANONYMISATION_DELETE_TABLES as readonly string[]).toContain("lax_auctions_use");
  });
});
