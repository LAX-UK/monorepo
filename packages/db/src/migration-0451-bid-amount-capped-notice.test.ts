import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { NOTIFICATION_TYPES } from "./schema/notifications.js";

const drizzleDir = join(dirname(fileURLToPath(import.meta.url)), "../drizzle");
const read = (name: string) => readFileSync(join(drizzleDir, name), "utf8");
const TAG = "0451_bid_amount_capped_notice";
/** The migration before this one. */
const PREVIOUS = "0450_closing_soon_email_lot";
const migration = read(`${TAG}.sql`);
const rollback = read("0451_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

/** The types a rebuilt `notification_type_check` in `sql` allows. */
function typeCheckList(sql: string): string[] {
  const at = sql.lastIndexOf("ADD CONSTRAINT notification_type_check");
  const list = sql.slice(at, sql.indexOf(")", sql.indexOf("IN (", at)));
  return [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1] as string);
}

describe("migration 0451 bid amount capped notice", () => {
  it("is the next journal entry, and its rollback removes its own ledger row", () => {
    const entry = journal.entries.find((e) => e.tag === TAG);
    const previous = journal.entries.find((e) => e.tag === PREVIOUS);
    expect(entry?.idx).toBe((previous?.idx ?? Number.NaN) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(rollback).toContain(`WHERE created_at = ${entry?.when};`);
  });

  it("adds bid_amount_capped and keeps every earlier type, under a lock timeout", () => {
    const before = typeCheckList(read("0406_delivery_quote_decline.sql"));
    expect(typeCheckList(migration)).toEqual([...before, "bid_amount_capped"]);
    expect(NOTIFICATION_TYPES).toContain("bid_amount_capped");
    expect([...NOTIFICATION_TYPES]).toEqual(typeCheckList(migration));
    expect(migration.indexOf("SET LOCAL lock_timeout")).toBeLessThan(
      migration.indexOf("ALTER TABLE"),
    );
    // Nothing is rewritten or removed.
    expect(migration).not.toMatch(/\bUPDATE\b|\bDELETE\b|DROP COLUMN|DROP TABLE/);
  });

  it("rolls back to the 0406 list, removing only what it added", () => {
    expect(typeCheckList(rollback)).toEqual(
      typeCheckList(read("0406_delivery_quote_decline.sql")).slice(0),
    );
    expect(rollback).toContain("DELETE FROM notification WHERE type = 'bid_amount_capped';");
    expect(rollback).toMatch(/^BEGIN;$/m);
    expect(rollback).toMatch(/^COMMIT;$/m);
  });
});
