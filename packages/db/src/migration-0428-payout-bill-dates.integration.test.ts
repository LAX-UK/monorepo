import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  runMigrationsPerTransaction,
  runMigrationsPerTransactionThrough,
} from "./migrate-runner.js";
import {
  migrationTestDatabaseUrl as migrationUrl,
  withTemporaryDatabase,
} from "./testing/temporary-database.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rollback = readFileSync(join(__dirname, "../drizzle/0428_rollback.sql"), "utf8");
/** The journal times of 0427, the migration before 0428, and of 0428 itself. */
const THROUGH_0427 = 1815134400000;
const WHEN_0428 = 1815220800000;

async function ledgerEntries(pool: import("pg").Pool): Promise<number[]> {
  const { rows } = await pool.query<{ created_at: string }>(
    "select created_at from drizzle.__drizzle_migrations where created_at = $1",
    [WHEN_0428],
  );
  return rows.map((r) => Number(r.created_at));
}

async function seedPayout(pool: import("pg").Pool): Promise<string> {
  const user = `m0428-${Math.random().toString(36).slice(2)}`;
  await pool.query(
    `insert into "user" (id, name, email, created_at, updated_at) values ($1, 'M', $2, now(), now())`,
    [user, `${user}@integration.test`],
  );
  const entity = (
    await pool.query<{ id: string }>(
      `insert into legal_entity (kind, subkind, display_name, created_by_user_id)
       values ('individual', 'private_collector', 'M0428', $1) returning id`,
      [user],
    )
  ).rows[0]?.id;
  const row = await pool.query<{ id: string }>(
    `insert into payout (legal_entity_id, period_start, period_end, gross_amount, platform_fee,
                         stripe_fee, net_amount)
     values ($1, now() - interval '1 day', now(), 10, 0, 0, 10) returning id`,
    [entity],
  );
  return row.rows[0]?.id ?? "";
}

describe.skipIf(!migrationUrl)("migration 0428 payout bill dates", { timeout: 180_000 }, () => {
  it("dates an open payout with no live bill by its freeze day, and leaves every other payout as it was", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0427);
      const bill = async (payoutId: string, state: string) =>
        pool.query(
          `insert into accounting_document (product, legal_entity, kind, lax_reference, source_event_ref,
                  payload, net_pence, vat_pence, gross_pence, state)
           values ('bid', 'london_auction_xchange', 'bill', $1, $2, '{}'::jsonb, 100, 0, 100, $3)`,
          [`LAX-BID-BILL-${payoutId}`, `domain_event:${payoutId}`, state],
        );
      const noBill = await seedPayout(pool);
      const liveBill = await seedPayout(pool);
      await bill(liveBill, "pending");
      const cancelledBill = await seedPayout(pool);
      await bill(cancelledBill, "cancelled");
      const paid = await seedPayout(pool);
      await pool.query("update payout set status = 'paid' where id = $1", [paid]);
      await runMigrationsPerTransaction(pool);
      const after = await seedPayout(pool);
      const flag = async (id: string) =>
        (await pool.query("select bill_at_creation as b from payout where id = $1", [id])).rows[0]
          ?.b;
      // Only an open payout nobody has a live bill for is dated by its freeze day.
      expect(await flag(noBill)).toBe(false);
      expect(await flag(cancelledBill)).toBe(false);
      expect(await flag(liveBill)).toBe(true);
      expect(await flag(paid)).toBe(true);
      // A row the previous release inserts after the migration is billed at creation, as it does.
      expect(await flag(after)).toBe(true);
      const { rows } = await pool.query(
        "select frozen_at, bill_version from payout where id = $1",
        [after],
      );
      expect(rows[0]).toEqual({ frozen_at: null, bill_version: 1 });
    });
  });

  it("refuses a bill version below 1 and a freeze moment on an open payout", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const id = await seedPayout(pool);
      await expect(
        pool.query("update payout set bill_version = 0 where id = $1", [id]),
      ).rejects.toThrow(/payout_bill_version_check/);
      await expect(
        pool.query("update payout set frozen_at = now() where id = $1", [id]),
      ).rejects.toThrow(/payout_frozen_at_check/);
      await pool.query("update payout set status = 'in_transit', frozen_at = now() where id = $1", [
        id,
      ]);
    });
  });

  it("rolls back to the state before, and applies again", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0428);
      await pool.query(rollback);
      expect(await ledgerEntries(pool)).toEqual([]);
      const gone = await pool.query(
        `select 1 from information_schema.columns
          where table_name = 'payout' and column_name in ('frozen_at', 'bill_at_creation', 'bill_version')`,
      );
      expect(gone.rowCount).toBe(0);
      await runMigrationsPerTransactionThrough(pool, WHEN_0428);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0428]);
    });
  });

  it("refuses to roll back while a payout is billed by a later version or its freeze day, changing nothing", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const id = await seedPayout(pool);
      await pool.query("update payout set bill_version = 2 where id = $1", [id]);
      await expect(pool.query(rollback)).rejects.toThrow(/keep 0428/);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0428]);
    });
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const id = await seedPayout(pool);
      await pool.query(
        "update payout set status = 'in_transit', frozen_at = now(), bill_at_creation = false where id = $1",
        [id],
      );
      await expect(pool.query(rollback)).rejects.toThrow(/keep 0428/);
    });
  });

  it("rolls back harmlessly where 0428 never ran", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0427);
      await pool.query(rollback);
      await runMigrationsPerTransaction(pool);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0428]);
    });
  });
});
