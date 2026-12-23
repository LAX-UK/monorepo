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
const rollback = readFileSync(join(__dirname, "../drizzle/0427_rollback.sql"), "utf8");
/** The journal times of 0426, the migration before 0427, and of 0427 itself. */
const THROUGH_0426 = 1815048000000;
const WHEN_0427 = 1815134400000;

async function ledgerEntries(pool: import("pg").Pool): Promise<number[]> {
  const { rows } = await pool.query<{ created_at: string }>(
    "select created_at from drizzle.__drizzle_migrations where created_at = $1",
    [WHEN_0427],
  );
  return rows.map((r) => Number(r.created_at));
}

describe.skipIf(!migrationUrl)("migration 0427 lax auctions use", { timeout: 180_000 }, () => {
  it("creates the table with its checks and indexes", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const checks = await pool.query<{ conname: string }>(
        `select conname from pg_constraint
          where conrelid = 'public.lax_auctions_use'::regclass and contype = 'c' order by conname`,
      );
      expect(checks.rows.map((r) => r.conname)).toEqual([
        "lax_auctions_use_has_fact",
        "lax_auctions_use_sign_in_order",
        "lax_auctions_use_sign_ins_together",
      ]);
      const indexes = await pool.query<{ indexname: string }>(
        `select indexname from pg_indexes
          where tablename = 'lax_auctions_use' and indexname <> 'lax_auctions_use_pkey' order by 1`,
      );
      expect(indexes.rows.map((r) => r.indexname)).toEqual([
        "lax_auctions_use_first_signed_in_idx",
        "lax_auctions_use_joined_idx",
      ]);
    });
  });

  it("rolls back to the state before, and applies again", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0427);
      await pool.query(rollback);
      expect(await ledgerEntries(pool)).toEqual([]);
      const gone = await pool.query<{ table: string | null }>(
        "select to_regclass('public.lax_auctions_use')::text as \"table\"",
      );
      expect(gone.rows[0]?.table).toBeNull();
      await runMigrationsPerTransactionThrough(pool, WHEN_0427);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0427]);
    });
  });

  it("refuses to roll back while a record exists, and changes nothing", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      await pool.query(
        "insert into lax_auctions_use (subject_id, joined_at) values ('m0427-subject', now())",
      );
      await expect(pool.query(rollback)).rejects.toThrow(/cannot be rebuilt/);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0427]);
    });
  });

  it("rolls back harmlessly where 0427 never ran", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0426);
      await pool.query(rollback);
      await runMigrationsPerTransaction(pool);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0427]);
    });
  });
});
