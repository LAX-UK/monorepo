import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { marketingConsentRecord } from "./schema/marketing-consent-record.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0444_marketing_consent_record";
/** The statements only: comments are prose and may name any word. */
const migration = read(`${TAG}.sql`)
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("--"))
  .join("\n");
const rollback = read("0444_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0444 marketing consent record", () => {
  it("is journalled once, after the entry before it", () => {
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[index];
    const previous = journal.entries[index - 1];
    expect(entry?.when).toBe(1816603200000);
    expect(entry?.idx).toBeGreaterThan(previous?.idx ?? Number.POSITIVE_INFINITY);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
  });

  it("only adds a table: no drop, rewrite or backfill", () => {
    expect(migration).toMatch(/SET LOCAL lock_timeout/);
    expect(migration).not.toMatch(/\b(DROP|TRUNCATE|UPDATE|INSERT|ALTER)\b|DELETE FROM/);
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS "marketing_consent_record"');
  });

  it("cascades with the user and is unique per action", () => {
    expect(migration).toContain(
      'FOREIGN KEY ("subject_id") REFERENCES "user"("id") ON DELETE CASCADE',
    );
    expect(migration).toContain('UNIQUE ("action_kind", "action_id")');
  });

  it("indexes open records by subject (partial) and by capture time", () => {
    expect(migration).toMatch(
      /"marketing_consent_record_open_subject_idx"\s+ON "marketing_consent_record" \("subject_id"\)\s+WHERE "revoked_at" IS NULL;/,
    );
    expect(migration).toMatch(
      /"marketing_consent_record_captured_at_idx"\s+ON "marketing_consent_record" \("captured_at"\);/,
    );
  });

  it("keeps no network or page data", () => {
    expect(migration).not.toMatch(/"(ip|ip_address|user_agent|ua|page_url|event_source_url)"/);
  });

  it("is mirrored by the schema", () => {
    expect(getTableName(marketingConsentRecord)).toBe("marketing_consent_record");
    const columns = Object.values(getTableColumns(marketingConsentRecord)).map((c) => c.name);
    expect(columns.sort()).toEqual(
      [
        "id",
        "subject_id",
        "action_kind",
        "action_id",
        "consent_version",
        "consent_chosen_at",
        "marketing_offered",
        "fbp",
        "fbc",
        "captured_at",
        "revoked_at",
        "revoked_reason",
        "used_at",
      ].sort(),
    );
    const config = getTableConfig(marketingConsentRecord);
    expect(config.uniqueConstraints.map((u) => u.columns.map((c) => c.name))).toEqual([
      ["action_kind", "action_id"],
    ]);
    expect(config.indexes.map((i) => i.config.name).sort()).toEqual([
      "marketing_consent_record_captured_at_idx",
      "marketing_consent_record_open_subject_idx",
    ]);
    expect(config.foreignKeys[0]?.onDelete).toBe("cascade");
  });

  it("rolls back by dropping the table and its ledger row", () => {
    expect(rollback).toContain('DROP TABLE IF EXISTS "marketing_consent_record"');
    expect(rollback).toContain("created_at = 1816603200000");
  });
});
