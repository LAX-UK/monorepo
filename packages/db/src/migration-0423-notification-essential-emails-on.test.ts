import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0423_notification_essential_emails_on";
const migration = read(`${TAG}.sql`);
const rollback = read("0423_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const statements = migration.replace(/--.*$/gm, "");

describe("migration 0423 notification essential emails on", () => {
  it("is journalled after 0422, and the rollback clears its ledger row", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(previous?.tag).toBe("0422_payment_refund_reconcile_drop_old_key");
    expect(entry?.idx).toBe((previous?.idx ?? 0) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${entry?.when};`,
    );
  });

  it("waits briefly for locks and changes the default last, without rewriting the table", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    expect(statements).toMatch(/ALTER COLUMN "outbid_email" SET DEFAULT true/);
    expect(statements.indexOf("SET DEFAULT true")).toBeGreaterThan(
      statements.indexOf('UPDATE "notification_preference"'),
    );
    expect(statements).not.toMatch(/\bDROP\b|\bTRUNCATE\b|ADD COLUMN|SET NOT NULL/);
  });

  it("switches on only rows whose locked email is off, keeping them first", () => {
    const keep = statements.indexOf(
      'INSERT INTO "drizzle"."notification_essential_emails_before_0423"',
    );
    const update = statements.indexOf('UPDATE "notification_preference"');
    expect(keep).toBeGreaterThan(-1);
    expect(update).toBeGreaterThan(keep);
    expect(statements).toMatch(/WHERE "outbid_email" = false OR "won_email" = false/);
    expect(statements).toMatch(/ON CONFLICT \("user_id"\) DO NOTHING/);
    expect(statements).toMatch(/FROM "drizzle"\."notification_essential_emails_before_0423" AS b/);
    expect(statements).toMatch(/WHERE b\."user_id" = p\."user_id"/);
    expect(statements.slice(update)).not.toMatch(
      /watchlist|lost_email|ending_soon|payment_email|submission/,
    );
  });

  it("says the saved table holds user ids and is dropped by a later migration", () => {
    expect(migration).toMatch(/holds user ids/);
    expect(migration).toMatch(/follow-up migration drops it/);
  });

  it("rolls back the default and the kept values, only for rows not changed since", () => {
    expect(rollback).toMatch(/SET DEFAULT false/);
    expect(rollback).toMatch(/p\."outbid_email" = true AND p\."won_email" = true/);
    expect(rollback).toMatch(
      /IF to_regclass\('drizzle\.notification_essential_emails_before_0423'\)/,
    );
    expect(rollback).toMatch(
      /DROP TABLE IF EXISTS "drizzle"\."notification_essential_emails_before_0423"/,
    );
  });
});
