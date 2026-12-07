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
const rollback = readFileSync(join(__dirname, "../drizzle/0432_rollback.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(join(__dirname, "../drizzle/meta/_journal.json"), "utf8"),
) as { entries: { tag: string; when: number }[] };
const at = journal.entries.findIndex((e) => e.tag === "0432_payout_send_state");
/** The journal times of the migration before 0432, and of 0432 itself. */
const THROUGH_BEFORE = journal.entries[at - 1]?.when ?? 0;
const WHEN_0432 = journal.entries[at]?.when ?? 0;

async function ledgerEntries(pool: import("pg").Pool): Promise<number[]> {
  const { rows } = await pool.query<{ created_at: string }>(
    "select created_at from drizzle.__drizzle_migrations where created_at = $1",
    [WHEN_0432],
  );
  return rows.map((r) => Number(r.created_at));
}

async function seed(pool: import("pg").Pool, status: string) {
  const user = `m0432-${Math.random().toString(36).slice(2)}`;
  await pool.query(
    `insert into "user" (id, name, email, created_at, updated_at) values ($1, 'M', $2, now(), now())`,
    [user, `${user}@integration.test`],
  );
  const entity = (
    await pool.query<{ id: string }>(
      `insert into legal_entity (kind, subkind, display_name, created_by_user_id)
       values ('individual', 'private_collector', 'M0432', $1) returning id`,
      [user],
    )
  ).rows[0]?.id;
  const payout = (
    await pool.query<{ id: string }>(
      `insert into payout (legal_entity_id, period_start, period_end, gross_amount, platform_fee,
                           stripe_fee, net_amount, status)
       values ($1, now() - interval '1 day', now(), 10, 0, 0, 10, $2) returning id`,
      [entity, status],
    )
  ).rows[0]?.id;
  return { payout };
}

const addExtra = (
  pool: import("pg").Pool,
  payout: string | undefined,
  status: string,
  key: string,
) =>
  pool.query(
    `insert into payout_disbursement (payout_id, method, status, amount_minor, idempotency_key)
     values ($1, 'stripe', $2, 500, $3)`,
    [payout, status, key],
  );

describe.skipIf(!migrationUrl)("migration 0432 payout send state", { timeout: 180_000 }, () => {
  it("adds the columns, empty on every existing row, the requeue count at zero", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_BEFORE);
      const { payout } = await seed(pool, "paid");
      await runMigrationsPerTransactionThrough(pool, WHEN_0432);
      const { rows } = await pool.query(
        "select send_requested_at, send_requeued_at, send_requeue_count, send_needs_attention_at from payout where id = $1",
        [payout],
      );
      expect(rows[0]).toEqual({
        send_requested_at: null,
        send_requeued_at: null,
        send_requeue_count: 0,
        send_needs_attention_at: null,
      });
      const cols = await pool.query(
        `select 1 from information_schema.columns
          where table_name = 'payout_disbursement' and column_name = 'stripe_confirmed_at'`,
      );
      expect(cols.rowCount).toBe(1);
    });
  });

  it("allows one live extra-payments transfer per payout, and another once it is refused", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0432);
      const { payout } = await seed(pool, "sending");
      await addExtra(pool, payout, "pending", "k1");
      await expect(addExtra(pool, payout, "created", "k2")).rejects.toThrow(
        /payout_disbursement_extra_live_uidx/,
      );
      await pool.query(
        "update payout_disbursement set status = 'failed' where idempotency_key = 'k1'",
      );
      await addExtra(pool, payout, "pending", "k2");
    });
  });

  it("does not count a legacy row or a payment by hand as the extra transfer", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0432);
      const { payout } = await seed(pool, "paid");
      await pool.query(
        `insert into payout_disbursement (payout_id, method, status, amount_minor, stripe_transfer_id, legacy)
         values ($1, 'stripe', 'created', 1000, 'tr_legacy', true)`,
        [payout],
      );
      await addExtra(pool, payout, "pending", "k1");
    });
  });

  it("rolls back to the state before, and applies again", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0432);
      await pool.query(rollback);
      expect(await ledgerEntries(pool)).toEqual([]);
      const gone = await pool.query(
        `select 1 from information_schema.columns
          where (table_name = 'payout' and column_name in
                  ('send_requested_at', 'send_requeued_at', 'send_requeue_count', 'send_needs_attention_at'))
             or (table_name = 'payout_disbursement' and column_name = 'stripe_confirmed_at')`,
      );
      expect(gone.rowCount).toBe(0);
      await runMigrationsPerTransactionThrough(pool, WHEN_0432);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0432]);
    });
  });

  it("refuses to roll back while a payout is sending or a transfer is confirmed, changing nothing", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0432);
      await seed(pool, "sending");
      await expect(pool.query(rollback)).rejects.toThrow(/keep 0432/);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0432]);
    });
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0432);
      const { payout } = await seed(pool, "paid");
      await pool.query(
        `insert into payout_disbursement (payout_id, method, status, amount_minor, stripe_transfer_id, stripe_confirmed_at)
         values ($1, 'stripe', 'created', 1000, 'tr_confirmed', now())`,
        [payout],
      );
      await expect(pool.query(rollback)).rejects.toThrow(/keep 0432/);
    });
  });

  it("rolls back harmlessly where 0432 never ran", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_BEFORE);
      await pool.query(rollback);
      await runMigrationsPerTransactionThrough(pool, WHEN_0432);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0432]);
    });
  });
});
