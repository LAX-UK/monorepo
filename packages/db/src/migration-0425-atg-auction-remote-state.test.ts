import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { API_DENY_TABLES, API_READ_TABLES, WORKER_FULL_TABLES } from "./migrate-roles.js";
import { atgAuctionLink } from "./schema/atg-sync.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0425_atg_auction_remote_state";
const migration = read(`${TAG}.sql`);
const rollback = read("0425_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const statements = migration.replace(/--.*$/gm, "");
const added = [...statements.matchAll(/ADD COLUMN IF NOT EXISTS "(\w+)" ([^,;]+)/g)].map((m) => ({
  name: m[1] as string,
  definition: (m[2] as string).trim(),
}));

describe("migration 0425 atg auction remote state", () => {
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

  it("waits briefly for locks and only adds nullable columns without defaults", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    expect(statements).not.toMatch(/\b(DROP|UPDATE|DELETE|NOT NULL|DEFAULT)\b/i);
    expect(added.map((c) => c.name)).toEqual([
      "remote_checked_at",
      "remote_published",
      "remote_approved",
      "remote_status_code",
      "remote_missing_at",
      "remote_starts_at",
      "remote_ends_at",
    ]);
    expect(added.map((c) => c.definition)).toEqual([
      "timestamp with time zone",
      "boolean",
      "boolean",
      "integer",
      "timestamp with time zone",
      "timestamp with time zone",
      "timestamp with time zone",
    ]);
  });

  it("matches the Drizzle schema, and the rollback drops each column", () => {
    const declared = Object.values(getTableColumns(atgAuctionLink)).map((c) => c.name);
    for (const { name } of added) {
      expect(declared, name).toContain(name);
      expect(rollback, name).toContain(`DROP COLUMN IF EXISTS "${name}"`);
    }
  });

  it("keeps the link table in the worker full-access list and out of the API deny and read-only lists", () => {
    // The grants are table-level, so the new columns need no new grant.
    expect(WORKER_FULL_TABLES).toContain("atg_auction_link");
    expect(API_DENY_TABLES as readonly string[]).not.toContain("atg_auction_link");
    expect(API_READ_TABLES as readonly string[]).not.toContain("atg_auction_link");
  });
});
