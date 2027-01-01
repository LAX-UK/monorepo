import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ACCOUNTING_RELEASE_SHOP_ORDER_BASIS_ROLES,
  API_ACCOUNTING_BOOK_TODAY_COLUMNS,
  API_ACCOUNTING_RELEASE_COLUMNS,
  API_ACCOUNTING_REQUEUE_COLUMNS,
  SHOP_ACCOUNTING_QUEUE_HISTORY_TABLES,
  SHOP_ACCOUNTING_QUEUE_READ_TABLES,
  SHOP_ACCOUNTING_QUEUE_UPDATE_COLUMNS,
  SHOP_ZOHO_BOOKS_SELECT_COLUMNS,
} from "./migrate-roles.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0448_shop_accounting_queue";
const WHEN = 1816948800000;
const migration = read(`${TAG}.sql`);
const rollback = read("0448_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

const statements = (sql: string) =>
  sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");

/** The text of one function in a migration file. */
function functionBody(sql: string, name: string): string {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION "${name}"()`);
  const end = sql.indexOf("$fn$;", sql.indexOf("AS $fn$", start));
  return sql.slice(start, end);
}

describe("migration 0448 shop accounting queue", () => {
  it("is journalled once, right after the previous migration, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index]?.idx).toBe((journal.entries[index - 1]?.idx ?? 0) + 1);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
    expect(journal.entries[index]?.when).toBe(WHEN);
  });

  it("only replaces the two guard functions: no drop, rewrite, table or grant", () => {
    expect(migration).toMatch(/SET LOCAL lock_timeout = '5s'/);
    const sql = statements(migration);
    expect(sql).not.toMatch(
      /\bINSERT\b|\bUPDATE\b|\bDELETE FROM\b|\bDROP\b|\bALTER\b|\bCREATE TABLE\b/,
    );
    expect(sql).not.toMatch(/\bGRANT\b|\bREVOKE\b/i);
    expect(sql.match(/CREATE OR REPLACE FUNCTION/g)).toHaveLength(2);
  });

  it("holds shop_app to the same moves as api_app, and only to London Art Exchange documents", () => {
    for (const [name, source, guard] of [
      [
        "accounting_document_api_requeue_only",
        "0438_buyer_default_credit_note.sql",
        / {2}-- LAX Admin's role moves London Art Exchange Ltd's documents only\.\n {2}IF current_user = 'shop_app' AND OLD\."legal_entity" IS DISTINCT FROM 'london_art_exchange' THEN\n[\s\S]*? {2}END IF;\n/,
      ],
      [
        "accounting_document_event_api_requeue_only",
        "0382_accounting_parked_documents.sql",
        / {2}-- LAX Admin's role records history for London Art Exchange Ltd's documents only\.\n {2}IF current_user = 'shop_app' AND NOT EXISTS \([\s\S]*? {2}END IF;\n/,
      ],
    ] as const) {
      const before = functionBody(read(source), name);
      const after = functionBody(migration, name);
      expect(before).toContain("IF current_user <> 'api_app' THEN");
      expect(after).toContain("IF current_user NOT IN ('api_app', 'shop_app') THEN");
      // The one added rule names the company; take it out and only the early exit differs.
      expect(after).toMatch(guard);
      expect(after).toContain("'london_art_exchange'");
      expect(after.replace(guard, "")).toBe(
        before.replace(
          "IF current_user <> 'api_app' THEN",
          "IF current_user NOT IN ('api_app', 'shop_app') THEN",
        ),
      );
    }
  });

  it("is undone by restoring both bodies and removing its ledger row", () => {
    expect(rollback).toMatch(/^BEGIN;$/m);
    expect(rollback).toMatch(/^COMMIT;$/m);
    for (const [name, source] of [
      ["accounting_document_api_requeue_only", "0438_buyer_default_credit_note.sql"],
      ["accounting_document_event_api_requeue_only", "0382_accounting_parked_documents.sql"],
    ] as const) {
      expect(functionBody(rollback, name)).toBe(functionBody(read(source), name));
    }
    // shop_app loses the write grants that went with it, and keeps its SELECT.
    const sql = statements(rollback);
    expect(sql).toMatch(/REVOKE UPDATE ON TABLE "accounting_document" FROM "shop_app";/);
    expect(sql).toMatch(
      /REVOKE INSERT, UPDATE ON TABLE "accounting_document_event" FROM "shop_app";/,
    );
    expect(sql).not.toMatch(/REVOKE[^;]*SELECT/);
    expect(sql).toMatch(/pg_roles WHERE rolname = 'shop_app'/);
    expect(sql.indexOf("REVOKE")).toBeLessThan(sql.indexOf("CREATE OR REPLACE FUNCTION"));
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${WHEN};`,
    );
  });
});

describe("shop_app accounting grants (applied by db:roles)", () => {
  it("gives it the Bid API's requeue and release columns, no more", () => {
    expect([...SHOP_ACCOUNTING_QUEUE_READ_TABLES]).toEqual([
      "accounting_document",
      "accounting_document_event",
    ]);
    expect([...SHOP_ACCOUNTING_QUEUE_HISTORY_TABLES]).toEqual(["accounting_document_event"]);
    expect([...SHOP_ACCOUNTING_QUEUE_UPDATE_COLUMNS].sort()).toEqual(
      [
        ...API_ACCOUNTING_REQUEUE_COLUMNS,
        ...API_ACCOUNTING_RELEASE_COLUMNS,
        ...API_ACCOUNTING_BOOK_TODAY_COLUMNS,
      ].sort(),
    );
    expect(SHOP_ACCOUNTING_QUEUE_UPDATE_COLUMNS as readonly string[]).not.toContain("provider");
    expect(SHOP_ACCOUNTING_QUEUE_UPDATE_COLUMNS as readonly string[]).not.toContain("legal_entity");
    expect(SHOP_ACCOUNTING_QUEUE_UPDATE_COLUMNS as readonly string[]).not.toContain(
      "lax_reference",
    );
  });

  it("may call the release basis function", () => {
    expect([...ACCOUNTING_RELEASE_SHOP_ORDER_BASIS_ROLES]).toContain("shop_app");
  });

  it("reads only non-secret Books connection columns, never a token or who connected", () => {
    expect([...SHOP_ZOHO_BOOKS_SELECT_COLUMNS].sort()).toEqual([
      "connected_at",
      "connection_status",
      "last_refresh_error_code",
      "last_refreshed_at",
      "legal_entity",
    ]);
    for (const column of SHOP_ZOHO_BOOKS_SELECT_COLUMNS) {
      expect(column).not.toMatch(/token|sealed|connected_by|organization/);
    }
  });
});
