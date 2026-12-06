import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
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
const rollback = readFileSync(join(__dirname, "../drizzle/0429_rollback.sql"), "utf8");
/** The journal times of 0428, the migration before 0429, and of 0429 itself. */
const THROUGH_0428 = 1815220800000;
const WHEN_0429 = 1815307200000;
const INDEX = "payout_one_open_per_seller_uidx";

async function seller(pool: pg.Pool): Promise<string> {
  const user = `m0429-${Math.random().toString(36).slice(2)}`;
  await pool.query(
    `insert into "user" (id, name, email, created_at, updated_at) values ($1, 'M', $2, now(), now())`,
    [user, `${user}@integration.test`],
  );
  const { rows } = await pool.query<{ id: string }>(
    `insert into legal_entity (kind, subkind, display_name, created_by_user_id)
     values ('organisation', 'gallery', 'M0429', $1) returning id`,
    [user],
  );
  return (rows[0] as { id: string }).id;
}

async function openPayout(pool: pg.Pool, entity: string, status = "scheduled"): Promise<void> {
  await pool.query(
    `insert into payout (legal_entity_id, period_start, period_end, gross_amount, platform_fee,
                         stripe_fee, net_amount, status, frozen_at)
     values ($1, now() - interval '1 day', now(), 10, 0, 0, 10, $2,
             case when $2 = 'scheduled' then null else now() end)`,
    [entity, status],
  );
}

const hasIndex = async (pool: pg.Pool) =>
  (await pool.query("select 1 from pg_indexes where indexname = $1", [INDEX])).rows.length > 0;
const ledger = async (pool: pg.Pool) =>
  (
    await pool.query("select 1 from drizzle.__drizzle_migrations where created_at = $1", [
      WHEN_0429,
    ])
  ).rows.length;

describe.skipIf(!migrationUrl)(
  "migration 0429 one open payout per seller",
  { timeout: 180_000 },
  () => {
    it("builds the index where each seller has at most one open payout, and refuses a second", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, THROUGH_0428);
        const entity = await seller(pool);
        await openPayout(pool, entity);
        await openPayout(pool, entity, "in_transit");
        await openPayout(pool, entity, "paid");
        await runMigrationsPerTransaction(pool);
        expect(await hasIndex(pool)).toBe(true);
        await expect(openPayout(pool, entity)).rejects.toThrow(INDEX);
        // A seller with no open payout may open one.
        await expect(openPayout(pool, await seller(pool))).resolves.toBeUndefined();
      });
    });

    it("does not fail where a seller has several open payouts: it builds nothing and leaves it to the backfill", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, THROUGH_0428);
        const entity = await seller(pool);
        await openPayout(pool, entity);
        await openPayout(pool, entity);
        await runMigrationsPerTransaction(pool);
        expect(await ledger(pool)).toBe(1);
        expect(await hasIndex(pool)).toBe(false);
      });
    });

    it("rolls back to the state before, and applies again", async () => {
      await withTemporaryDatabase(async (pool) => {
        // Up to 0429 only: the ledger refuses a rollback of a migration that a later one follows.
        await runMigrationsPerTransactionThrough(pool, WHEN_0429);
        expect(await hasIndex(pool)).toBe(true);
        await pool.query(rollback);
        expect(await hasIndex(pool)).toBe(false);
        expect(await ledger(pool)).toBe(0);
        await runMigrationsPerTransactionThrough(pool, WHEN_0429);
        expect(await ledger(pool)).toBe(1);
        expect(await hasIndex(pool)).toBe(true);
      });
    });

    it("rolls back harmlessly where 0429 never ran", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, THROUGH_0428);
        await pool.query(rollback);
        await runMigrationsPerTransaction(pool);
        expect(await ledger(pool)).toBe(1);
      });
    });
  },
);
