import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { absenteeBid } from "./schema/absentee-bid.js";
import {
  BID_CEILING_DEFAULT_SETTING_KEY,
  bidBiddingSetting,
  bidLargeConfirmationUse,
} from "./schema/bid-bidding-setting.js";
import { lot } from "./schema/lots.js";
import { sale } from "./schema/sales.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0449_bid_limits_persistence";
/** The statements only: comments are prose and may name any word. */
const migration = read(`${TAG}.sql`)
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("--"))
  .join("\n");
const rollback = read("0449_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0449 bid limits persistence", () => {
  it("is journalled once, last, after the entry before it", () => {
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[index];
    const previous = journal.entries[index - 1];
    expect(previous?.tag).toBe("0448_shop_accounting_queue");
    expect(entry?.when).toBe(1817035200000);
    expect(entry?.idx).toBe((previous?.idx ?? Number.NaN) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(index).toBe(journal.entries.length - 1);
  });

  it("only adds: no drop, rewrite, truncate or update, and a short lock wait", () => {
    expect(migration).toMatch(/SET LOCAL lock_timeout = '5s'/);
    expect(migration).not.toMatch(/\b(DROP|TRUNCATE)\b|\bUPDATE "|DELETE FROM/);
    expect(migration).toContain(
      'ALTER TABLE "sale" ADD COLUMN IF NOT EXISTS "bid_ceiling" numeric(18, 2);',
    );
    expect(migration).toContain(
      'ALTER TABLE "lot" ADD COLUMN IF NOT EXISTS "bid_ceiling" numeric(18, 2);',
    );
    expect(migration).toContain(
      'ALTER TABLE "absentee_bid" ADD COLUMN IF NOT EXISTS "large_confirmed_at" timestamp with time zone;',
    );
  });

  it("bounds a ceiling above zero and up to the technical maximum, validated without a long lock", () => {
    for (const table of ["sale", "lot"]) {
      expect(migration).toContain(`"${table}_bid_ceiling_range_check"`);
      expect(migration).toContain(
        `ALTER TABLE "${table}" VALIDATE CONSTRAINT "${table}_bid_ceiling_range_check";`,
      );
    }
    expect(migration).toContain('"bid_ceiling" > 0 AND "bid_ceiling" <= 1000000000.00');
  });

  it("seeds only the platform default ceiling, and leaves an edited value alone", () => {
    expect(migration).toMatch(
      /INSERT INTO "bid_bidding_setting" \("key", "value"\)\s+VALUES \('bid_ceiling_default', '100000000\.00'\)\s+ON CONFLICT \("key"\) DO NOTHING;/,
    );
    expect(migration.match(/INSERT INTO/g)).toHaveLength(1);
    expect(BID_CEILING_DEFAULT_SETTING_KEY).toBe("bid_ceiling_default");
  });

  it("keeps used confirmation tokens by a primary key and an index for the purge", () => {
    expect(migration).toContain('"token_id" text PRIMARY KEY NOT NULL');
    expect(migration).toMatch(
      /"bid_large_confirmation_use_used_at_idx"\s+ON "bid_large_confirmation_use" \("used_at"\);/,
    );
  });

  it("is mirrored by the schema", () => {
    expect(getTableName(bidBiddingSetting)).toBe("bid_bidding_setting");
    expect(
      Object.values(getTableColumns(bidBiddingSetting))
        .map((c) => c.name)
        .sort(),
    ).toEqual(["key", "updated_at", "updated_by", "value"]);
    expect(getTableConfig(bidBiddingSetting).foreignKeys[0]?.onDelete).toBe("set null");
    expect(getTableName(bidLargeConfirmationUse)).toBe("bid_large_confirmation_use");
    expect(
      Object.values(getTableColumns(bidLargeConfirmationUse))
        .map((c) => c.name)
        .sort(),
    ).toEqual(["token_id", "used_at"]);
    expect(getTableConfig(bidLargeConfirmationUse).indexes.map((i) => i.config.name)).toEqual([
      "bid_large_confirmation_use_used_at_idx",
    ]);
    for (const table of [lot, sale]) {
      const column = getTableColumns(table).bidCeiling;
      expect(column?.name).toBe("bid_ceiling");
      expect(column?.notNull).toBe(false);
      expect(getTableConfig(table).checks.map((c) => c.name)).toContain(
        `${getTableName(table)}_bid_ceiling_range_check`,
      );
    }
    const confirmed = getTableColumns(absenteeBid).largeConfirmedAt;
    expect(confirmed?.name).toBe("large_confirmed_at");
    expect(confirmed?.notNull).toBe(false);
  });

  it("rolls back every change and the ledger row, and is safe to run twice", () => {
    for (const statement of [
      'DROP TABLE IF EXISTS "bid_large_confirmation_use"',
      'DROP TABLE IF EXISTS "bid_bidding_setting"',
      'ALTER TABLE IF EXISTS "absentee_bid" DROP COLUMN IF EXISTS "large_confirmed_at"',
      'ALTER TABLE IF EXISTS "lot" DROP COLUMN IF EXISTS "bid_ceiling"',
      'ALTER TABLE IF EXISTS "sale" DROP COLUMN IF EXISTS "bid_ceiling"',
    ]) {
      expect(rollback).toContain(statement);
    }
    expect(rollback).toContain("created_at = 1817035200000");
    expect(rollback.match(/^BEGIN;$/m)).not.toBeNull();
    expect(rollback.match(/^COMMIT;$/m)).not.toBeNull();
  });
});
