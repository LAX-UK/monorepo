import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { runMigrationsPerTransactionThrough } from "./migrate-runner.js";
import {
  migrationTestDatabaseUrl as migrationUrl,
  withTemporaryDatabase,
} from "./testing/temporary-database.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rollback = readFileSync(join(__dirname, "../drizzle/0421_rollback.sql"), "utf8");
/** The journal time of 0421: these tests run on the database as 0421 leaves it. */
const MIGRATION_0421_FOLDER_MILLIS = 1814616000000;
const OLD_KEY = "payment_refund_reconcile_payment_id_unique";
const BACKUP = "payment_refund_reconcile_0421_removed";

async function seedPayment(pool: pg.Pool): Promise<string> {
  const userId = `m0421-${randomUUID()}`;
  const entityId = randomUUID();
  const lotId = randomUUID();
  const paymentId = randomUUID();
  await pool.query(
    `insert into "user" (id, name, email, email_verified, created_at, updated_at)
     values ($1, $1, $2, true, now(), now())`,
    [userId, `${userId}@integration.test`],
  );
  await pool.query(
    `insert into legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
     values ($1, 'Seller', 'individual', 'private_collector', $2, 'approved')`,
    [entityId, userId],
  );
  await pool.query(
    `insert into lot (id, seller_legal_entity_id, title, auction_type, starting_price,
       current_price, start_time, end_time, status, winner_id, buyer_legal_entity_id)
     values ($1, $2, 'Lot', 'english', 100, 100, now() - interval '30 days',
       now() - interval '20 days', 'ended', $3, $2)`,
    [lotId, entityId, userId],
  );
  await pool.query(
    `insert into payment (id, lot_id, buyer_id, buyer_legal_entity_id, seller_legal_entity_id,
       amount, platform_fee, status)
     values ($1, $2, $3, $4, $4, 100.00, 0, 'captured'::payment_status)`,
    [paymentId, lotId, userId, entityId],
  );
  return paymentId;
}

type Seed = {
  refund: string | null;
  reconciled: boolean;
  /** Minutes after the base time the row was last updated. */
  updatedAt: number;
};

async function seedRows(pool: pg.Pool, paymentId: string, rows: Seed[]): Promise<string[]> {
  const ids: string[] = [];
  for (const row of rows) {
    const id = randomUUID();
    ids.push(id);
    await pool.query(
      `insert into payment_refund_reconcile (id, payment_id, stripe_refund_id, payload,
         reconciled_at, updated_at)
       values ($1, $2, $3, '{}'::jsonb,
         case when $4::boolean then timestamptz '2026-01-02' else null end,
         timestamptz '2026-01-01' + ($5::int * interval '1 minute'))`,
      [id, paymentId, row.refund, row.reconciled, row.updatedAt],
    );
  }
  return ids;
}

const rowIds = async (pool: pg.Pool, table: string, paymentId: string) =>
  (
    await pool.query<{ id: string }>(`select id from ${table} where payment_id = $1`, [paymentId])
  ).rows.map((r) => r.id);

/** The expand release, then the follow-up that drops the old key, as a payment may hold several rows. */
async function dropOldKey(pool: pg.Pool) {
  await pool.query(`alter table payment_refund_reconcile drop constraint ${OLD_KEY}`);
}

describe.skipIf(!migrationUrl)("migration 0421 payment refund reconcile per refund", () => {
  it("adds the per-refund indexes beside the old key, so the running release keeps working", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, MIGRATION_0421_FOLDER_MILLIS);
      const paymentId = await seedPayment(pool);
      // The running release's statement: an upsert on the payment alone.
      const upsert = `insert into payment_refund_reconcile (payment_id, payload)
                      values ($1, '{"n":1}'::jsonb)
                      on conflict (payment_id) do update set payload = excluded.payload`;
      await pool.query(upsert, [paymentId]);
      await pool.query(upsert, [paymentId]);
      expect((await pool.query("select 1 from payment_refund_reconcile")).rowCount).toBe(1);
      // The new release's statement for a refund with an id, with the old key still in place.
      const second = await seedPayment(pool);
      const keyed = `insert into payment_refund_reconcile (payment_id, stripe_refund_id, payload)
                     values ($1, 're_1', '{}'::jsonb)
                     on conflict (payment_id, stripe_refund_id) where stripe_refund_id is not null
                     do update set payload = excluded.payload`;
      await pool.query(keyed, [second]);
      await pool.query(keyed, [second]);
      expect((await rowIds(pool, "payment_refund_reconcile", second)).length).toBe(1);
    });
  }, 120_000);

  it("rolls back keeping the refund finance still has to act on, over a newer settled one, and copies what it removes", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, MIGRATION_0421_FOLDER_MILLIS);
      await dropOldKey(pool);
      const paymentId = await seedPayment(pool);
      // A flagged (unreconciled) older row, and two newer settled ones.
      const [flagged, settledOld, settledNew] = await seedRows(pool, paymentId, [
        { refund: "re_flagged", reconciled: false, updatedAt: 1 },
        { refund: "re_old", reconciled: true, updatedAt: 5 },
        { refund: "re_new", reconciled: true, updatedAt: 9 },
      ]);

      await pool.query(rollback);

      expect(await rowIds(pool, "payment_refund_reconcile", paymentId)).toEqual([flagged]);
      expect((await rowIds(pool, BACKUP, paymentId)).sort()).toEqual(
        [settledOld, settledNew].sort(),
      );
      const keys = await pool.query<{ name: string }>(
        `select conname as name from pg_constraint where conname = $1
         union all select indexname from pg_indexes
         where indexname like 'payment_refund_reconcile_payment_%_uidx'`,
        [OLD_KEY],
      );
      expect(keys.rows.map((r) => r.name)).toEqual([OLD_KEY]);
      const journal = await pool.query(
        "select 1 from drizzle.__drizzle_migrations where created_at = 1814616000000",
      );
      expect(journal.rowCount).toBe(0);
    });
  }, 120_000);

  it("rolls back, among rows that all need action, keeping the most recently updated, then the highest id", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, MIGRATION_0421_FOLDER_MILLIS);
      await dropOldKey(pool);
      const byUpdate = await seedPayment(pool);
      const [older, newer] = await seedRows(pool, byUpdate, [
        { refund: "re_1", reconciled: false, updatedAt: 1 },
        { refund: "re_2", reconciled: false, updatedAt: 2 },
      ]);
      const byId = await seedPayment(pool);
      const tied = await seedRows(pool, byId, [
        { refund: "re_1", reconciled: true, updatedAt: 3 },
        { refund: "re_2", reconciled: true, updatedAt: 3 },
      ]);

      await pool.query(rollback);

      expect(await rowIds(pool, "payment_refund_reconcile", byUpdate)).toEqual([newer]);
      expect(await rowIds(pool, BACKUP, byUpdate)).toEqual([older]);
      expect(await rowIds(pool, "payment_refund_reconcile", byId)).toEqual([
        [...tied].sort().at(-1),
      ]);
    });
  }, 120_000);

  it("leaves a payment with one row untouched, and can be run on a table the old key never left", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, MIGRATION_0421_FOLDER_MILLIS);
      const paymentId = await seedPayment(pool);
      const [only] = await seedRows(pool, paymentId, [
        { refund: null, reconciled: true, updatedAt: 1 },
      ]);

      await pool.query(rollback);

      expect(await rowIds(pool, "payment_refund_reconcile", paymentId)).toEqual([only]);
      expect(await rowIds(pool, BACKUP, paymentId)).toEqual([]);
    });
  }, 120_000);
});
