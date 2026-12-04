import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0424_sale_paddle_ledger";
const migration = read(`${TAG}.sql`);
const rollback = read("0424_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const statements = migration.replace(/--.*$/gm, "");

describe("migration 0424 sale paddle ledger", () => {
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

  it("waits briefly for locks and separates its statements", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    expect(migration.match(/-->\s*statement-breakpoint/g)?.length).toBeGreaterThanOrEqual(6);
  });

  it("keys the ledger on sale and number, so a number is never held twice in a sale", () => {
    expect(statements).toMatch(
      /CONSTRAINT "sale_paddle_sale_id_paddle_number_pk" PRIMARY KEY \("sale_id", "paddle_number"\)/,
    );
    expect(statements).toMatch(/"registration_id" uuid,/);
    expect(statements).toMatch(
      /FOREIGN KEY \("registration_id"\) REFERENCES "public"\."sale_registration"\("id"\) ON DELETE set null/,
    );
    expect(statements).toMatch(/\("released_at" IS NULL\) = \("released_reason" IS NULL\)/);
    expect(rollback).toMatch(
      /DROP CONSTRAINT IF EXISTS "sale_registration_paddle_number_range_check"/,
    );
  });

  it("lets a registration hold at most one unreleased number", () => {
    expect(statements).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "sale_paddle_held_registration_uidx"\s+ON "sale_paddle" \("registration_id"\)\s+WHERE "registration_id" IS NOT NULL AND "released_at" IS NULL/,
    );
  });

  it("adds the origin column with a constant default and a checked set of values", () => {
    expect(statements).toMatch(
      /ADD COLUMN IF NOT EXISTS "origin" text DEFAULT 'requested' NOT NULL/,
    );
    expect(statements).toMatch(/CHECK \("origin" IN \('requested', 'desk', 'automatic'\)\)/);
  });

  it("limits paddle numbers to 1-99999 on both tables, adds the checks NOT VALID and validates them only when no row is outside", () => {
    expect(statements).toMatch(
      /ADD CONSTRAINT "sale_registration_paddle_number_range_check"\s+CHECK \("paddle_number" IS NULL OR "paddle_number" BETWEEN 1 AND 99999\) NOT VALID/,
    );
    expect(statements).toMatch(
      /ADD CONSTRAINT "sale_paddle_number_check"\s+CHECK \("paddle_number" BETWEEN 1 AND 99999\) NOT VALID/,
    );
    expect(statements).toMatch(/IF NOT EXISTS \(\s*SELECT 1 FROM "sale_registration"/);
    expect(statements).toMatch(/VALIDATE CONSTRAINT "sale_registration_paddle_number_range_check"/);
    expect(statements).toMatch(/VALIDATE CONSTRAINT "sale_paddle_number_check"/);
    expect(statements).toMatch(/VALIDATE CONSTRAINT "sale_registration_origin_check"/);
    expect(statements).not.toMatch(/ADD CONSTRAINT "[a-z_]+"\s+CHECK \([^;]*\);/);
  });

  it("states that a schema rollback refuses by design and the production plan keeps the schema", () => {
    expect(rollback).toMatch(/roll back the image and keep the schema/);
    expect(rollback).toMatch(/reconciles any drift/);
  });

  it("seeds the ledger from the paddles registrations hold, and again changes nothing", () => {
    expect(statements).toMatch(/INSERT INTO "sale_paddle"/);
    expect(statements).toMatch(/WHERE "paddle_number" IS NOT NULL/);
    expect(statements).toMatch(/ON CONFLICT \("sale_id", "paddle_number"\) DO NOTHING/);
    expect(statements).not.toMatch(/DELETE FROM|DROP TABLE|TRUNCATE/);
  });

  it("rolls back safely when the migration never ran, and refuses to forget what only it records", () => {
    expect(rollback).toMatch(/IF to_regclass\('public\.sale_paddle'\) IS NOT NULL/);
    expect(rollback).toMatch(/column_name = 'origin'/);
    expect(rollback).toMatch(/WHERE "released_at" IS NOT NULL/);
    expect(rollback).toMatch(/WHERE "origin" = 'automatic'/);
    expect(rollback).toMatch(/DROP TABLE IF EXISTS "sale_paddle"/);
    expect(rollback).toMatch(/DROP COLUMN IF EXISTS "origin"/);
  });
});
