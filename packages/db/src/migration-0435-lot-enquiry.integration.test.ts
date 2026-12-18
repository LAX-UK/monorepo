import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runMigrationsPerTransactionThrough } from "./migrate-runner.js";
import {
  migrationTestDatabaseUrl as migrationUrl,
  withTemporaryDatabase,
} from "./testing/temporary-database.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rollback = readFileSync(join(__dirname, "../drizzle/0435_rollback.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(join(__dirname, "../drizzle/meta/_journal.json"), "utf8"),
) as { entries: { tag: string; when: number }[] };
const at = journal.entries.findIndex((e) => e.tag === "0435_lot_enquiry");
/** The journal times of the migration before 0435, and of 0435 itself. */
const THROUGH_BEFORE = journal.entries[at - 1]?.when ?? 0;
const WHEN_0435 = journal.entries[at]?.when ?? 0;

type Pool = import("pg").Pool;

const insertEnquiry = async (pool: Pool, intent: string): Promise<string> => {
  const { rows } = await pool.query(
    `insert into marketing_enquiry (intent, topic, name, email, message)
     values ($1, 'buying', 'Test Sender', 'sender@example.com', 'A message of enough length')
     returning id`,
    [intent],
  );
  return rows[0].id;
};

const insertLotRow = (pool: Pool, enquiryId: string) =>
  pool.query(
    `insert into marketing_enquiry_lot (enquiry_id, title, sale_id, sale_title)
     values ($1, 'Untitled', gen_random_uuid(), 'A sale')`,
    [enquiryId],
  );

describe.skipIf(!migrationUrl)("migration 0435 lot enquiry", { timeout: 180_000 }, () => {
  it("keeps enquiries that were there as they were, and accepts the lot intent after", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_BEFORE);
      await expect(insertEnquiry(pool, "lot")).rejects.toThrow(/marketing_enquiry_intent_check/);
      const before = await insertEnquiry(pool, "general");

      await runMigrationsPerTransactionThrough(pool, WHEN_0435);

      const kept = await pool.query("select intent from marketing_enquiry where id = $1", [before]);
      expect(kept.rows[0]).toEqual({ intent: "general" });
      expect(await insertEnquiry(pool, "lot")).toBeTruthy();
      const lots = await pool.query("select count(*)::int as n from marketing_enquiry_lot");
      expect(lots.rows[0]).toEqual({ n: 0 });
    });
  });

  it("refuses a snapshot whose estimate is half given, reversed or in a bad currency", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0435);
      const enquiry = await insertEnquiry(pool, "lot");
      const snapshot = (low: number | null, high: number | null, currency: string | null) =>
        pool.query(
          `insert into marketing_enquiry_lot
             (enquiry_id, title, sale_id, sale_title, estimate_low_minor, estimate_high_minor, estimate_currency)
           values ($1, 'T', gen_random_uuid(), 'S', $2, $3, $4)`,
          [enquiry, low, high, currency],
        );
      await expect(snapshot(200_000, null, "GBP")).rejects.toThrow(/estimate_check/);
      await expect(snapshot(300_000, 200_000, "GBP")).rejects.toThrow(/estimate_check/);
      await expect(snapshot(200_000, 300_000, null)).rejects.toThrow(/estimate_check/);
      await expect(snapshot(200_000, 300_000, "gbp")).rejects.toThrow(/currency_check/);
      await snapshot(200_000, 300_000, "GBP");
    });
  });

  it("drops the snapshot with its enquiry", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0435);
      const enquiry = await insertEnquiry(pool, "lot");
      await insertLotRow(pool, enquiry);
      await pool.query("delete from marketing_enquiry where id = $1", [enquiry]);
      const left = await pool.query("select count(*)::int as n from marketing_enquiry_lot");
      expect(left.rows[0]).toEqual({ n: 0 });
    });
  });

  it("rolls back to general enquiries, runs twice without error, and can be applied again", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0435);
      const enquiry = await insertEnquiry(pool, "lot");
      await insertLotRow(pool, enquiry);

      await pool.query(rollback);
      const row = await pool.query("select intent from marketing_enquiry where id = $1", [enquiry]);
      expect(row.rows[0]).toEqual({ intent: "general" });
      const table = await pool.query("select to_regclass('marketing_enquiry_lot') as t");
      expect(table.rows[0]).toEqual({ t: null });
      const ledger = await pool.query(
        "select 1 from drizzle.__drizzle_migrations where created_at = $1",
        [WHEN_0435],
      );
      expect(ledger.rowCount).toBe(0);
      await expect(insertEnquiry(pool, "lot")).rejects.toThrow(/marketing_enquiry_intent_check/);

      await pool.query(rollback);
      await runMigrationsPerTransactionThrough(pool, WHEN_0435);
      expect(await insertEnquiry(pool, "lot")).toBeTruthy();
    });
  });
});
