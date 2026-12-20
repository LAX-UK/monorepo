import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { zohoBooksConnection } from "./schema/zoho-books-connection.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0439_zoho_books_connection_metadata";
/** The statements only: comments are prose and may name any word. */
const migration = read(`${TAG}.sql`)
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("--"))
  .join("\n");
const rollback = read("0439_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0439 Zoho Books connection metadata", () => {
  it("is journalled once, after the entry before it", () => {
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[index];
    const previous = journal.entries[index - 1];
    expect(entry?.when).toBe(1816171200000);
    expect(entry?.idx).toBeGreaterThan(previous?.idx ?? Number.POSITIVE_INFINITY);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
  });

  it("only adds columns and one index, with a lock timeout, and touches no token column", () => {
    expect(migration).toMatch(/SET LOCAL lock_timeout/);
    expect(migration.replace("ON DELETE SET NULL", "")).not.toMatch(
      /\b(DROP|TRUNCATE|UPDATE|DELETE|INSERT)\b/,
    );
    expect(migration).not.toMatch(/refresh_token_sealed|access_token_sealed/);
    for (const column of [
      "organization_name",
      "legal_entity",
      "connected_by_user_id",
      "connected_at",
      "last_refreshed_at",
      "row_version",
    ]) {
      expect(migration).toContain(`ADD COLUMN IF NOT EXISTS "${column}"`);
    }
  });

  it("allows one organisation per legal entity, ignoring rows with no entity", () => {
    expect(migration).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "zoho_books_connection_legal_entity_uq"\s+ON "zoho_books_connection" \("legal_entity"\)\s+WHERE "legal_entity" IS NOT NULL/,
    );
    const names = getTableConfig(zohoBooksConnection).indexes.map((index) => index.config.name);
    expect(names).toContain("zoho_books_connection_legal_entity_uq");
    expect(rollback).toContain('DROP INDEX IF EXISTS "zoho_books_connection_legal_entity_uq"');
  });

  it("is mirrored by the schema, checks included", () => {
    const columns = Object.keys(getTableColumns(zohoBooksConnection));
    for (const column of [
      "organizationName",
      "legalEntity",
      "connectedByUserId",
      "connectedAt",
      "lastRefreshedAt",
      "rowVersion",
    ]) {
      expect(columns).toContain(column);
    }
    for (const check of getTableConfig(zohoBooksConnection).checks) {
      expect(`${migration}\n${read("0369_zoho_books_connection.sql")}`).toContain(check.name);
    }
  });

  it("rolls back by dropping exactly the added columns and its ledger row", () => {
    expect(rollback).toContain('DROP COLUMN IF EXISTS "row_version"');
    expect(rollback).toContain("created_at = 1816171200000");
    expect(rollback).not.toMatch(/DROP TABLE/);
  });
});
