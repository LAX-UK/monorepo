import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  WORKER_ANONYMISATION_SCRUB_COLUMNS,
  WORKER_ENQUIRY_REPLY_DRAFT_TABLES,
} from "./migrate-roles.js";
import { marketingEnquiryReplyDraft } from "./schema/marketing-enquiry-workflow.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0436_enquiry_reply_data";
const migration = read(`${TAG}.sql`);
const rollback = read("0436_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0436 enquiry reply data", () => {
  it("is journalled once, right after the previous migration, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index]?.idx).toBe((journal.entries[index - 1]?.idx ?? 0) + 1);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
    expect(journal.entries[index]?.when).toBe(1815912000000);
  });

  it("is additive and does not rewrite existing rows", () => {
    expect(migration).toMatch(/SET LOCAL lock_timeout = '5s'/);
    const statements = migration
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    expect(statements).not.toMatch(/\bINSERT\b|\bUPDATE\b|\bDELETE FROM\b|\bDROP (TABLE|COLUMN)\b/);
  });

  it("creates every column the draft schema declares", () => {
    for (const column of Object.values(getTableColumns(marketingEnquiryReplyDraft))) {
      expect(migration).toContain(`"${column.name}"`);
    }
  });

  it("gives the worker the grants erasure and the purge need, and nothing wider", () => {
    expect([...WORKER_ENQUIRY_REPLY_DRAFT_TABLES]).toEqual(["marketing_enquiry_reply_draft"]);
    const scrub = WORKER_ANONYMISATION_SCRUB_COLUMNS.find(
      ([table]) => table === "marketing_enquiry_message",
    );
    expect([...(scrub?.[1] ?? [])]).toContain("rfc_message_id");
  });

  it("is undone by dropping the table and the column and removing its ledger row", () => {
    expect(rollback).toMatch(/DROP TABLE IF EXISTS "marketing_enquiry_reply_draft"/);
    expect(rollback).toMatch(/DROP COLUMN IF EXISTS "rfc_message_id"/);
    expect(rollback).toContain(
      "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815912000000;",
    );
    expect(rollback).toMatch(/^BEGIN;/m);
    expect(rollback).toMatch(/COMMIT;/);
  });
});
