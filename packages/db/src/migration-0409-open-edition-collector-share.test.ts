import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const drizzleDir = join(dirname(fileURLToPath(import.meta.url)), "../drizzle");
const read = (name: string) => readFileSync(join(drizzleDir, name), "utf8");
const TAG = "0409_open_edition_collector_share";
const migration = read(`${TAG}.sql`);
const rollback = read("0409_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0409 open edition collector share", () => {
  it("is the next journal entry after 0408, and its rollback removes its own ledger row", () => {
    const entry = journal.entries.find((e) => e.tag === TAG);
    const previous = journal.entries.find((e) => e.tag === "0408_item_submission_soft_delete");
    expect(entry?.idx).toBe((previous?.idx ?? Number.NaN) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(rollback).toContain(`WHERE created_at = ${entry?.when};`);
    expect(rollback).toMatch(/^BEGIN;$/m);
    expect(rollback).toMatch(/^COMMIT;$/m);
  });

  it("sets a lock timeout before changing any table", () => {
    expect(migration.indexOf("SET LOCAL lock_timeout")).toBeLessThan(
      migration.indexOf("ALTER TABLE"),
    );
    expect(rollback.indexOf("SET LOCAL lock_timeout")).toBeLessThan(
      rollback.indexOf("ALTER TABLE"),
    );
  });

  it("adds the ratio, batch counts and held mark, re-runnably, and the rollback drops them", () => {
    for (const column of [
      '"open_ratio_buyer" integer',
      '"open_ratio_artist" integer',
      '"open_ratio_lax" integer',
      '"buyer_count" integer DEFAULT 0 NOT NULL',
      '"held_for_buyer_count" integer DEFAULT 0 NOT NULL',
      '"held_for_buyer" boolean DEFAULT false NOT NULL',
      '"open_ratio_period" integer DEFAULT 0 NOT NULL',
      '"ratio_period" integer DEFAULT 0 NOT NULL',
      '"collector_hold_ended_at" timestamp with time zone',
    ]) {
      expect(migration).toContain(`ADD COLUMN IF NOT EXISTS ${column}`);
    }
    for (const column of [
      "open_ratio_buyer",
      "open_ratio_artist",
      "open_ratio_lax",
      "buyer_count",
      "held_for_buyer_count",
      "held_for_buyer",
      "open_ratio_period",
      "ratio_period",
      "collector_hold_ended_at",
    ]) {
      expect(rollback).toContain(`DROP COLUMN IF EXISTS "${column}"`);
    }
  });

  it("gives every existing open run the ratio equal to its percent, with nothing for the collector", () => {
    expect(migration).toMatch(
      /SET "open_ratio_buyer" = 0,\s+"open_ratio_artist" = "open_default_artist_pct",\s+"open_ratio_lax" = 100 - "open_default_artist_pct"\s+WHERE "run_kind" = 'open'/,
    );
    // The percent stays, so the running release and the rollback can still read it.
    expect(migration).not.toMatch(/DROP COLUMN/);
    expect(rollback).toContain('SET "open_default_artist_pct" = round(');
    // A batch that gave the collector prints keeps the old two-way check by folding them into
    // the artist's count in the same update.
    expect(rollback).toContain(
      'SET "artist_count" = "artist_count" + "buyer_count", "buyer_count" = 0',
    );
  });

  it("adds checks NOT VALID and validates them outside the write lock", () => {
    for (const name of [
      "shop_artwork_run_open_ck",
      "shop_artwork_open_ratio_ck",
      "shop_edition_stock_batch_split_ck",
    ]) {
      expect(migration).toContain(`DROP CONSTRAINT IF EXISTS "${name}"`);
      expect(migration).toContain(`VALIDATE CONSTRAINT "${name}"`);
    }
    expect(migration).toContain('"shop_edition_held_for_buyer_ck"');
    expect(migration.match(/\) NOT VALID[,;]/g)?.length).toBe(4);
  });

  it("creates no table and grants nothing itself: the worker's column grants live in db:roles", () => {
    expect(migration).not.toMatch(/CREATE TABLE|GRANT/);
  });

  it("keeps a held print LAX's with its hold open, and an ended hold with the collector or LAX", () => {
    expect(migration).toMatch(
      /"held_for_buyer" = false OR \("allocation" = 'lax' AND "collector_hold_ended_at" IS NULL\)/,
    );
    expect(migration).toContain(`"allocation" IN ('lax', 'original_buyer_entitlement')`);
  });
});
