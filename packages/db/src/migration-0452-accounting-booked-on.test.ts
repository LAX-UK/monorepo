import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  API_ACCOUNTING_BOOK_TODAY_COLUMNS,
  SHOP_ACCOUNTING_QUEUE_UPDATE_COLUMNS,
} from "./migrate-roles.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0452_accounting_booked_on";
const WHEN = 1817294400000;
const migration = read(`${TAG}.sql`);
const rollback = read("0452_rollback.sql");
const before = read("0448_shop_accounting_queue.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

/** The text of one function in a migration file. */
function functionBody(sql: string, name: string): string {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION "${name}"()`);
  const end = sql.indexOf("$fn$;", sql.indexOf("AS $fn$", start));
  return sql.slice(start, end);
}

const DOCUMENT_GUARD = "accounting_document_api_requeue_only";
const HISTORY_GUARD = "accounting_document_event_api_requeue_only";

describe("migration 0452 accounting booked-on day", () => {
  it("is journalled once, right after the previous migration, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index]?.idx).toBe((journal.entries[index - 1]?.idx ?? 0) + 1);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
    expect(journal.entries[index]?.when).toBe(WHEN);
  });

  it("adds one nullable column and grants nothing itself", () => {
    expect(migration).toMatch(/SET LOCAL lock_timeout = '5s'/);
    expect(migration).toMatch(
      /ALTER TABLE "accounting_document" ADD COLUMN IF NOT EXISTS "booked_on" date;/,
    );
    expect(migration).not.toMatch(/\bGRANT\b|\bREVOKE\b|\bDROP\b/);
    expect([...API_ACCOUNTING_BOOK_TODAY_COLUMNS]).toEqual(["booked_on"]);
    expect(SHOP_ACCOUNTING_QUEUE_UPDATE_COLUMNS).toContain("booked_on");
  });

  it("only adds the booked-on rule to the document guard", () => {
    const added =
      / {2}-- The day a document is booked on moves only[\s\S]*?ERRCODE = 'insufficient_privilege';\n {2}END IF;\n/;
    const after = functionBody(migration, DOCUMENT_GUARD);
    expect(after).toMatch(added);
    expect(after.replace(added, "")).toBe(functionBody(before, DOCUMENT_GUARD));
  });

  it("lets a requeue's history name both days, and only as the document now holds them", () => {
    const after = functionBody(migration, HISTORY_GUARD);
    expect(after).toContain(`NEW."detail" - 'requestedBy' - 'previousDate' - 'bookedOn'`);
    expect(after).toContain(`to_char(d."booked_on", 'YYYY-MM-DD') = NEW."detail" ->> 'bookedOn'`);
    expect(after).toContain(`(NEW."detail" ->> 'previousDate')::date < d."booked_on"`);
  });

  it("rolls back to the previous guards, drops the column and its ledger row", () => {
    for (const name of [DOCUMENT_GUARD, HISTORY_GUARD]) {
      expect(functionBody(rollback, name)).toBe(functionBody(before, name));
    }
    expect(rollback).toContain(`DROP COLUMN IF EXISTS "booked_on"`);
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${WHEN};`,
    );
  });
});
