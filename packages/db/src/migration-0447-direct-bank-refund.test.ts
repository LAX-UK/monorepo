import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const statements = (sql: string) => sql.replace(/^\s*--.*$/gm, "");
const migration = statements(read("0447_direct_bank_refund.sql"));
const rollback = statements(read("0447_rollback.sql"));
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const TAG = "0447_direct_bank_refund";

describe("migration 0447 direct bank refunds", () => {
  it("is journalled right after 0446, in a journal that stays ordered", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(previous?.tag).toBe("0446_bid_invoice_follows_invoice");
    expect(entry?.idx).toBe((previous?.idx ?? Number.NaN) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(new Set(journal.entries.map((e) => e.idx)).size).toBe(journal.entries.length);
    expect(new Set(journal.entries.map((e) => e.when)).size).toBe(journal.entries.length);
  });

  it("only adds tables, indexes and triggers, takes a lock timeout first, and grants nothing itself", () => {
    expect(migration.indexOf("SET LOCAL lock_timeout")).toBeLessThan(migration.indexOf("CREATE"));
    for (const table of ["payment_bank_source", "direct_bank_refund", "direct_bank_refund_audit"]) {
      expect(migration).toContain(`CREATE TABLE IF NOT EXISTS "${table}"`);
    }
    expect(migration).not.toMatch(/GRANT|ALTER TABLE|DROP TABLE|DELETE FROM|INSERT INTO/);
  });

  it("holds the destination, the two people and one refund per credit note in the database", () => {
    expect(migration).toMatch(
      /"direct_bank_refund_destination_fk"\s+FOREIGN KEY \("bank_source_id", "sort_code", "account_last4"\)\s+REFERENCES "public"\."payment_bank_source"\("id", "sort_code", "account_last4"\)/,
    );
    expect(migration).toContain('"approved_by" <> "requested_by"');
    expect(migration).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "direct_bank_refund_credit_note_uidx"\s+ON "direct_bank_refund" \("credit_note_document_id"\)/,
    );
    expect(migration).toContain("CREATE CONSTRAINT TRIGGER");
    expect(migration).toContain("DEFERRABLE INITIALLY DEFERRED");
  });

  it("seals the account number at rest and keeps the digits out of the table", () => {
    const source = migration.slice(
      migration.indexOf('CREATE TABLE IF NOT EXISTS "payment_bank_source"'),
      migration.indexOf('CREATE TABLE IF NOT EXISTS "direct_bank_refund" ('),
    );
    expect(source).toContain('"account_number_sealed" text NOT NULL');
    expect(source).toMatch(/CHECK \("account_number_sealed" LIKE 'v1:%'\)/);
    // The last four are a plain column, not derived, and no digits check or plain column remains.
    expect(source).toMatch(/"account_last4" text NOT NULL/);
    expect(source).not.toContain("GENERATED");
    expect(source).not.toMatch(/"account_number" /);
    expect(source).not.toContain("{8}");
  });

  it("holds one current source per payment, history by supersession, and who recorded it", () => {
    expect(migration).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "payment_bank_source_current_uidx"\s+ON "payment_bank_source" \("payment_id"\) WHERE "superseded_at" IS NULL/,
    );
    expect(migration).toContain('"recorded_by" text NOT NULL');
    expect(migration).toContain('"supersedes_id" uuid');
    expect(migration).toContain('CREATE TRIGGER "payment_bank_source_guard"');
    expect(migration).toContain("a bank refund is live for the payment");
  });

  it("keeps the recorder of the source from approving, and lets a request be withdrawn", () => {
    expect(migration).toContain('CREATE TRIGGER "direct_bank_refund_approver_not_recorder"');
    expect(migration).toMatch(/BEFORE INSERT OR UPDATE OF "approved_by" ON "direct_bank_refund"/);
    expect(migration).toContain("'requested', 'approved', 'recorded', 'withdrawn'");
    expect(migration).toMatch(
      /"direct_bank_refund_credit_note_uidx"\s+ON "direct_bank_refund" \("credit_note_document_id"\) WHERE "status" <> 'withdrawn'/,
    );
    expect(migration).toContain('"withdrawn_by" text');
  });

  it("audits the source's history and a withdrawal in the same append-only trail", () => {
    for (const action of ["'withdrawn'", "'source_recorded'", "'source_superseded'"]) {
      expect(migration).toContain(action);
    }
    expect(migration).toContain('"payment_id" uuid,');
  });

  it("keeps the audit append-only and never stores a full account number outside the source", () => {
    expect(migration).toContain('BEFORE UPDATE OR DELETE ON "direct_bank_refund_audit"');
    expect(migration).toContain('BEFORE TRUNCATE ON "direct_bank_refund_audit"');
    const refundTable = migration.slice(
      migration.indexOf('CREATE TABLE IF NOT EXISTS "direct_bank_refund" ('),
      migration.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS "direct_bank_refund_credit_note_uidx"'),
    );
    expect(refundTable).not.toContain("account_number");
    const auditTable = migration.slice(
      migration.indexOf('CREATE TABLE IF NOT EXISTS "direct_bank_refund_audit"'),
    );
    expect(auditTable).not.toContain("account_number");
  });

  it("rolls back what it added and removes its own ledger row", () => {
    for (const table of ["direct_bank_refund_audit", "direct_bank_refund", "payment_bank_source"]) {
      expect(rollback).toContain(`DROP TABLE IF EXISTS "${table}"`);
    }
    expect(rollback.indexOf('DROP TABLE IF EXISTS "direct_bank_refund_audit"')).toBeLessThan(
      rollback.indexOf('DROP TABLE IF EXISTS "direct_bank_refund"'),
    );
    expect(rollback.indexOf('DROP TABLE IF EXISTS "direct_bank_refund"')).toBeLessThan(
      rollback.indexOf('DROP TABLE IF EXISTS "payment_bank_source"'),
    );
    expect(rollback.match(/DELETE FROM/g)).toHaveLength(1);
    const when = journal.entries.find((e) => e.tag === TAG)?.when;
    expect(rollback).toContain(`created_at = ${when}`);
    for (const fn of ["direct_bank_refund_approver_not_recorder", "payment_bank_source_guard"]) {
      expect(rollback).toContain(`DROP FUNCTION IF EXISTS "${fn}"()`);
    }
  });
});
