import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { API_PAYOUT_RECORD_TABLES } from "./migrate-roles.js";
import {
  payoutDisbursementReversal,
  payoutRecovery,
  payoutReversalRequest,
} from "./schema/payout-records.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0431_payout_reversals_and_recoveries";
const migration = read(`${TAG}.sql`);
const rollback = read("0431_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const statements = migration.replace(/--.*$/gm, "");

describe("migration 0431 payout reversals and recoveries", () => {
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

  it("waits briefly for locks and builds the constraint without a long table lock", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    expect(statements).toMatch(/"payout_line_location_ck"[^;]*NOT VALID;/);
    expect(statements).toContain(
      'ALTER TABLE "payout_line" VALIDATE CONSTRAINT "payout_line_location_ck"',
    );
    expect(statements).toContain("'recovery'");
  });

  it("keeps a reversal once per Stripe reversal ID", () => {
    expect(statements).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS "payout_disbursement_reversal_stripe_uidx"',
    );
    const config = getTableConfig(payoutDisbursementReversal);
    const index = config.indexes.find(
      (i) => i.config.name === "payout_disbursement_reversal_stripe_uidx",
    );
    expect(index?.config.unique).toBe(true);
    expect(index?.config.columns.map((c) => (c as { name: string }).name)).toEqual([
      "stripe_reversal_id",
    ]);
  });

  it("keeps money received once per seller and reference, whatever its case", () => {
    expect(statements).toContain('ON "payout_recovery" ("legal_entity_id", lower("reference"))');
    const config = getTableConfig(payoutRecovery);
    expect(
      config.indexes.find((i) => i.config.name === "payout_recovery_reference_uidx")?.config.unique,
    ).toBe(true);
  });

  it("keeps one request per Stripe key, and a settled request names its reversal", () => {
    expect(statements).toContain('CREATE TABLE IF NOT EXISTS "payout_reversal_request"');
    expect(statements).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS "payout_reversal_request_key_uidx"',
    );
    const config = getTableConfig(payoutReversalRequest);
    expect(
      config.indexes.find((i) => i.config.name === "payout_reversal_request_key_uidx")?.config
        .unique,
    ).toBe(true);
    expect(statements).toMatch(/"status" <> 'settled' OR "stripe_reversal_id" IS NOT NULL/);
  });

  it("makes a settled or cancelled request final with a trigger, and the rollback removes it", () => {
    expect(statements).toContain('CREATE TRIGGER "payout_reversal_request_final"');
    expect(statements).toMatch(/OLD\."status" IN \('settled', 'cancelled'\)/);
    expect(rollback).toContain('DROP FUNCTION IF EXISTS "payout_reversal_request_final"()');
  });

  it("marks a reversal counted before it was recorded, and lets a recovery line need no payment", () => {
    expect(statements).toContain('"legacy" boolean DEFAULT false NOT NULL');
    expect(statements).toMatch(
      /"payout_line_payment_required"[^;]*'reversal', 'recovery'[^;]*NOT VALID;/,
    );
    expect(statements).toContain(
      'ALTER TABLE "payout_line" VALIDATE CONSTRAINT "payout_line_payment_required"',
    );
  });

  it("gives the Bid API insert and read only, and the worker read only (db:roles)", () => {
    expect([...API_PAYOUT_RECORD_TABLES]).toEqual(
      expect.arrayContaining([
        "payout_disbursement_reversal",
        "payout_recovery",
        "payout_reversal_request",
      ]),
    );
  });

  it("rolls back only while nothing is recorded, then restores the narrower check", () => {
    expect(rollback).toMatch(/RAISE EXCEPTION 'transfer reversals are recorded[^']*keep 0431'/);
    expect(rollback).toMatch(/RAISE EXCEPTION 'money received from sellers[^']*keep 0431'/);
    expect(rollback).toMatch(/RAISE EXCEPTION 'lines are held for a recovery[^']*keep 0431'/);
    expect(rollback).toMatch(/RAISE EXCEPTION 'requests to reverse transfers[^']*keep 0431'/);
    expect(rollback).toMatch(/RAISE EXCEPTION 'recovery lines are on payouts[^']*keep 0431'/);
    expect(rollback).toContain('DROP TABLE IF EXISTS "payout_recovery"');
    expect(rollback).toContain('DROP TABLE IF EXISTS "payout_reversal_request"');
    expect(rollback).toContain("IN ('dispute', 'refund', 'staff') AND");
    // Run twice, as a chained rollback can, it does nothing the second time.
    expect(rollback).toMatch(
      /IF EXISTS \([\s\S]*column_name = 'held_at'[\s\S]*\) THEN\s+ALTER TABLE/,
    );
  });
});
