import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  API_DENY_TABLES,
  API_PAYOUT_RECORD_TABLES,
  API_PAYOUT_STATEMENT_TABLES,
  WORKER_DENY_TABLES,
  WORKER_FULL_TABLES,
  WORKER_READ_TABLES,
} from "./migrate-roles.js";
import {
  payoutApproval,
  payoutDisbursement,
  payoutSellerPreference,
  payoutStatement,
} from "./schema/payout-records.js";
import { payout, payoutLine } from "./schema/payouts.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0426_payout_modes_schema";
const migration = read(`${TAG}.sql`);
const rollback = read("0426_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const statements = migration.replace(/--.*$/gm, "");

const tables = [
  [payoutDisbursement, "payout_disbursement"],
  [payoutApproval, "payout_approval"],
  [payoutSellerPreference, "payout_seller_preference"],
  [payoutStatement, "payout_statement"],
] as const;

describe("migration 0426 payout modes schema", () => {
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
    expect(migration.match(/-->\s*statement-breakpoint/g)?.length).toBeGreaterThanOrEqual(40);
    expect(rollback).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
  });

  it("adds every check NOT VALID and validates it after, in the same migration", () => {
    const adds = [
      ...statements.matchAll(
        /ALTER TABLE "(\w+)" ADD CONSTRAINT "(\w+)" (?:CHECK|FOREIGN KEY)([^;]*);/g,
      ),
    ];
    expect(adds.length).toBeGreaterThanOrEqual(7);
    for (const [, table, name, rest] of adds) {
      expect(rest, `${name} is added NOT VALID`).toMatch(/NOT VALID\s*$/);
      expect(statements).toContain(`ALTER TABLE "${table}" VALIDATE CONSTRAINT "${name}";`);
    }
  });

  it("never rewrites or removes existing data", () => {
    expect(statements).not.toMatch(/\bDROP TABLE\b|\bTRUNCATE\b|\bDELETE FROM\b|^\s*UPDATE /im);
    // New columns on the existing tables are nullable and have no default.
    for (const column of ["paid_method", "closed_note", "paid_on", "cleared_on", "pay_by"]) {
      expect(statements).toMatch(new RegExp(`ADD COLUMN IF NOT EXISTS "${column}" [a-z ]+;`));
    }
  });

  it("accepts the two new statuses and keeps every old one", () => {
    const check = statements.match(/"payout_status_check" CHECK \(([^;]*?)\) NOT VALID/s)?.[1];
    for (const status of [
      "scheduled",
      "sending",
      "in_transit",
      "paid",
      "failed",
      "reversed",
      "clawback_pending",
      "transfer_blocked",
      "void",
    ]) {
      expect(check, status).toContain(`'${status}'`);
    }
  });

  it("checks the way a payout was paid by value, and only on a paid or reversed payout", () => {
    expect(statements).toMatch(
      /"paid_method" IS NULL OR \("paid_method" IN \('stripe', 'outside_stripe', 'none'\) AND "status" IN \('paid', 'reversed'\)\)/,
    );
    // Nothing forces a method on a paid payout: the previous release does not set one.
    expect(statements).not.toMatch(/"paid_method" IS NOT NULL/);
  });

  it("makes a line either held or on a payout, with held rows keyed by seller", () => {
    expect(statements).toMatch(/ALTER COLUMN "payout_id" DROP NOT NULL/);
    expect(statements).toMatch(
      /"payout_id" IS NOT NULL AND "held_at" IS NULL AND "held_reason" IS NULL/,
    );
    expect(statements).toMatch(
      /"payout_id" IS NULL AND "held_at" IS NOT NULL AND "held_reason" IS NOT NULL/,
    );
    expect(statements).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "payout_line_held_payment_kind_uidx"\s+ON "payout_line" \("held_legal_entity_id", "payment_id", "kind"\)\s+WHERE "payout_id" IS NULL AND "payment_id" IS NOT NULL/,
    );
    expect(statements).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "payout_line_held_source_event_uidx"\s+ON "payout_line" \("held_legal_entity_id", "payment_id", "kind", "source_event_id"\)\s+NULLS NOT DISTINCT\s+WHERE "payout_id" IS NULL AND "source_event_id" IS NOT NULL/,
    );
  });

  it("keeps one open payment approval per payout and a held line to one per event, even with no payment", () => {
    expect(statements).toMatch(
      /"payout_approval_payment_open_uidx"\s+ON "payout_approval" \("payout_id"\)\s+WHERE "kind" = 'payment'/,
    );
    expect(statements).toMatch(
      /"payout_line_held_source_event_uidx"\s+ON "payout_line" \([^)]*\)\s+NULLS NOT DISTINCT\s+WHERE "payout_id" IS NULL/,
    );
    expect(statements).toMatch(/"payout_disbursement_proof_key_check"/);
  });

  it("limits a disbursement to Stripe or a hand payment and a status the domain knows", () => {
    expect(statements).toMatch(/"method" IN \('stripe', 'outside_stripe'\)/);
    expect(statements).toMatch(/"status" IN \('pending', 'created', 'failed', 'outcome_unknown'\)/);
    expect(statements).toMatch(/"payout_disbursement_line_live_uidx"/);
    expect(statements).toMatch(/"payout_disbursement_outside_live_uidx"/);
  });

  it("matches the Drizzle schema column for column", () => {
    // Columns a later migration adds to these tables (0432: Stripe's confirmation of a transfer).
    const addedLater = new Set(["stripe_confirmed_at"]);
    const declared = (table: Parameters<typeof getTableColumns>[0]) =>
      Object.values(getTableColumns(table))
        .map((c) => c.name)
        .filter((name) => !addedLater.has(name));
    for (const column of declared(payout)) {
      if (["paid_method", "closed_note"].includes(column)) {
        expect(statements).toContain(`"${column}"`);
      }
    }
    for (const column of [
      "paid_on",
      "cleared_on",
      "pay_by",
      "held_at",
      "held_reason",
      "held_cause",
      "held_legal_entity_id",
    ]) {
      expect(declared(payoutLine)).toContain(column);
      expect(statements).toContain(`ADD COLUMN IF NOT EXISTS "${column}"`);
    }
    for (const [table, name] of tables) {
      expect(getTableName(table)).toBe(name);
      const block = statements.match(
        new RegExp(`CREATE TABLE IF NOT EXISTS "${name}" \\(([\\s\\S]*?)\\n\\);`),
      )?.[1];
      expect(block, name).toBeDefined();
      for (const column of declared(table)) {
        expect(block, `${name}.${column}`).toContain(`"${column}"`);
      }
      const inSql = [...(block ?? "").matchAll(/^ {2}"(\w+)" /gm)].map((m) => m[1]);
      expect([...inSql].sort()).toEqual([...declared(table)].sort());
    }
  });

  it("keeps statements immutable and names their storage by key", () => {
    expect(statements).toMatch(/BEFORE UPDATE OR DELETE ON "payout_statement"/);
    expect(statements).toMatch(/ERRCODE = 'restrict_violation'/);
    expect(statements).toMatch(/"storage_key" ~ '\^\[A-Za-z0-9\]\[A-Za-z0-9\._\/-\]\*\$'/);
    expect(statements).toMatch(/"relates_to_statement_id" uuid/);
    // The old column the previous release uses is left in place.
    expect(statements).not.toMatch(/statement_url/);
  });

  it("adds the payout setting keys with their defaults and leaves holds, start and accounts unset", () => {
    for (const key of [
      "payout_automatic_enabled",
      "payout_four_eyes_threshold_minor",
      "payout_batch_threshold_minor",
      "payout_automatic_cap_minor",
      "payout_recovery_task_days",
      "payout_settlement_period_business_days",
      "payout_proof_rule",
    ]) {
      expect(statements, key).toContain(`'${key}'`);
    }
    const inserted = statements.slice(statements.indexOf('INSERT INTO "bid_finance_setting"'));
    for (const unset of [
      "payout_hold_days_",
      "payout_settlement_start",
      "payout_paid_from_accounts",
    ]) {
      expect(inserted, unset).not.toContain(unset);
    }
    expect(inserted).toContain("('payout_automatic_enabled', 'off')");
    expect(inserted).toContain("('payout_four_eyes_threshold_minor', '1000000')");
    expect(inserted).toContain("('payout_automatic_cap_minor', '500000')");
  });

  it("refuses to roll back over anything only the new release writes, and is safe when it never ran", () => {
    for (const refusal of [
      /payout_id" IS NULL/,
      /"status" IN \('sending', 'void'\)/,
      /WHERE NOT "legacy"/,
      /payout_approval"\) THEN/,
      /payout_seller_preference"\) THEN/,
      /payout_statement"\) THEN/,
    ]) {
      expect(rollback).toMatch(refusal);
    }
    expect(rollback).toMatch(/to_regclass\('public\.payout_disbursement'\) IS NOT NULL/);
    expect(rollback).toMatch(/DROP TABLE IF EXISTS "payout_statement"/);
    expect(rollback).toMatch(/ALTER TABLE "payout_line" ALTER COLUMN "payout_id" SET NOT NULL/);
    expect(rollback).toMatch(/roll back the image and keep the schema/);
  });

  it("gives the new tables narrow grants: api adds and updates, statements insert only, nobody deletes", () => {
    expect([...API_PAYOUT_RECORD_TABLES]).toEqual([
      "payout_disbursement",
      "payout_approval",
      "payout_seller_preference",
      "payout_disbursement_reversal",
      "payout_recovery",
      "payout_reversal_request",
    ]);
    expect([...API_PAYOUT_STATEMENT_TABLES]).toEqual(["payout_statement"]);
    for (const name of [...API_PAYOUT_RECORD_TABLES, ...API_PAYOUT_STATEMENT_TABLES]) {
      expect([...API_DENY_TABLES]).not.toContain(name);
      expect([...WORKER_DENY_TABLES]).not.toContain(name);
      expect([...WORKER_FULL_TABLES]).not.toContain(name);
      expect([...WORKER_READ_TABLES]).toContain(name);
    }
  });
});
