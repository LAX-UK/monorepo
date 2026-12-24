import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  API_CLOSING_SOON_EMAIL_LOT_TABLES,
  WORKER_FULL_TABLES,
  WORKER_READ_TABLES,
} from "./migrate-roles.js";
import { closingSoonEmailLot } from "./schema/closing-soon-email-lot.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0450_closing_soon_email_lot";
const WHEN = 1817121600000;
const migration = read(`${TAG}.sql`);
const rollback = read("0450_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0450 closing soon email lot", () => {
  it("follows 0449 with the next idx and a later timestamp", () => {
    const index = journal.entries.findIndex((entry) => entry.tag === TAG);
    expect(index).toBeGreaterThan(0);
    const entry = journal.entries[index];
    const previous = journal.entries[index - 1];
    expect(previous?.tag).toBe("0449_bid_limits_persistence");
    expect(entry?.when).toBe(WHEN);
    expect(entry?.idx).toBe((previous?.idx ?? 0) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
  });

  it("only adds a table and an index, idempotently", () => {
    expect(migration).not.toMatch(/\bDROP\b/);
    expect(migration).toMatch(/CREATE TABLE IF NOT EXISTS "closing_soon_email_lot"/);
    expect(migration).toMatch(/PRIMARY KEY \("user_id", "lot_id"\)/);
    expect(migration).toMatch(/CREATE INDEX IF NOT EXISTS "closing_soon_email_lot_lot_idx"/);
  });

  it("has a rollback that drops the table and removes its ledger row", () => {
    expect(rollback).toMatch(/DROP TABLE IF EXISTS "closing_soon_email_lot"/);
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${WHEN};`,
    );
  });

  it("matches the schema; only the Bid API role may insert and read, the worker has no access", () => {
    expect(Object.keys(getTableColumns(closingSoonEmailLot)).sort()).toEqual(
      ["createdAt", "emailKey", "lotId", "userId"].sort(),
    );
    expect(API_CLOSING_SOON_EMAIL_LOT_TABLES).toContain("closing_soon_email_lot");
    expect(WORKER_FULL_TABLES).not.toContain("closing_soon_email_lot");
    expect(WORKER_READ_TABLES).not.toContain("closing_soon_email_lot");
  });
});
