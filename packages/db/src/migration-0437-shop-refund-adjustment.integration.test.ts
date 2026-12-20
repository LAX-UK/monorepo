import { randomUUID } from "node:crypto";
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
const rollback = readFileSync(join(__dirname, "../drizzle/0437_rollback.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(join(__dirname, "../drizzle/meta/_journal.json"), "utf8"),
) as { entries: { tag: string; when: number }[] };
const at = journal.entries.findIndex((e) => e.tag === "0437_shop_refund_adjustment");
const THROUGH_BEFORE = journal.entries[at - 1]?.when ?? 0;
const WHEN_0437 = journal.entries[at]?.when ?? 0;

type Pool = import("pg").Pool;
type PoolClient = import("pg").PoolClient;

/**
 * Inserts a payout and a refund without their parent rows (the order, the line, the party): the
 * tests are about the adjustment's own rules, and the parents' foreign keys are checked apart.
 */
const insertPayout = async (
  pool: Pool,
  gross = 40_000,
  extra: { deductions?: number; net?: number } = {},
) => {
  const id = randomUUID();
  await withTriggersOff(pool, (client) =>
    client.query(
      `insert into shop_payout_ledger
         (id, order_line_id, owner_party_id, gross_pence, deductions_pence, net_pence, payout_due_at)
       values ($1, $2, $3, $4, $5, $6, now())`,
      [
        id,
        randomUUID(),
        randomUUID(),
        gross,
        extra.deductions ?? 0,
        extra.net ?? gross - (extra.deductions ?? 0),
      ],
    ),
  );
  return id;
};

const insertRefund = async (pool: Pool) => {
  const id = randomUUID();
  await withTriggersOff(pool, (client) =>
    client.query(
      `insert into shop_refund (id, order_id, amount_pence, idempotency_key, requested_by_subject_id)
       values ($1, $2, 6000, $3, 'staff-1')`,
      [id, randomUUID(), `key-${id}`],
    ),
  );
  return id;
};

type Row = Partial<{
  share: number;
  defaults: [number, number, number] | null;
  split: [number, number, number] | null;
  status: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  note: string | null;
  reopened: string | null;
}>;

const insertAdjustment = async (pool: Pool, payout: string, refund: string, row: Row = {}) => {
  const defaults = row.defaults === undefined ? [6000, 0, 0] : row.defaults;
  const split = row.split ?? null;
  return withTriggersOff(pool, (client) =>
    client.query(
      `insert into shop_payout_refund_adjustment
         (payout_id, refund_id, share_pence,
          default_artist_pence, default_delivery_pence, default_goodwill_pence,
          artist_pence, delivery_pence, goodwill_pence,
          status, reviewed_by_subject_id, reviewed_at, review_note, reopened_reason)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        payout,
        refund,
        row.share ?? 6000,
        defaults?.[0] ?? null,
        defaults?.[1] ?? null,
        defaults?.[2] ?? null,
        split?.[0] ?? null,
        split?.[1] ?? null,
        split?.[2] ?? null,
        row.status ?? "to_review",
        row.reviewedBy ?? null,
        row.reviewedAt ?? null,
        row.note ?? null,
        row.reopened ?? null,
      ],
    ),
  );
};

describe.skipIf(!migrationUrl)(
  "migration 0437 shop refund adjustment",
  { timeout: 180_000 },
  () => {
    it("leaves existing payouts and refunds as they were", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, THROUGH_BEFORE);
        // Written the way the shop writes them: net = gross, no deductions.
        const payout = await insertPayoutBefore(pool);
        const refund = await insertRefundBefore(pool);

        await runMigrationsPerTransactionThrough(pool, WHEN_0437);

        const payouts = await pool.query(
          "select gross_pence, deductions_pence, net_pence, refunded_pence from shop_payout_ledger where id = $1",
          [payout],
        );
        expect(payouts.rows).toEqual([
          { gross_pence: 40_000, deductions_pence: 0, net_pence: 40_000, refunded_pence: 0 },
        ]);
        const refunds = await pool.query("select purpose from shop_refund where id = $1", [refund]);
        expect(refunds.rows).toEqual([{ purpose: "not_stated" }]);
        const adjustments = await pool.query(
          "select count(*)::int as n from shop_payout_refund_adjustment",
        );
        expect(adjustments.rows[0]).toEqual({ n: 0 });
      });
    });

    it("stops without changing anything when a payout's net does not add up", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, THROUGH_BEFORE);
        await withTriggersOff(pool, (client) =>
          client.query(
            `insert into shop_payout_ledger
           (order_line_id, owner_party_id, gross_pence, deductions_pence, net_pence, payout_due_at)
         values ($1, $2, 40000, 0, 39000, now())`,
            [randomUUID(), randomUUID()],
          ),
        );

        await expect(runMigrationsPerTransactionThrough(pool, WHEN_0437)).rejects.toThrow(
          /shop_payout_ledger_net_refunded_check/,
        );
        const column = await pool.query(
          `select 1 from information_schema.columns
          where table_name = 'shop_payout_ledger' and column_name = 'refunded_pence'`,
        );
        expect(column.rowCount).toBe(0);
      });
    });

    it("defaults a refund's purpose to not_stated and accepts only the listed purposes", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const refund = await insertRefund(pool);
        const row = await pool.query("select purpose from shop_refund where id = $1", [refund]);
        expect(row.rows).toEqual([{ purpose: "not_stated" }]);
        for (const purpose of ["item", "frame", "delivery", "goodwill", "whole_order"]) {
          await pool.query("update shop_refund set purpose = $2 where id = $1", [refund, purpose]);
        }
        await expect(
          pool.query("update shop_refund set purpose = 'other' where id = $1", [refund]),
        ).rejects.toThrow(/invalid input value for enum shop_refund_purpose/);
      });
    });

    it("keeps a payout's net equal to gross less deductions less refunded", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const payout = await insertPayout(pool, 40_000, { deductions: 5_000, net: 35_000 });
        const set = (refunded: number, net: number) =>
          pool.query(
            "update shop_payout_ledger set refunded_pence = $2, net_pence = $3 where id = $1",
            [payout, refunded, net],
          );

        await set(6_000, 29_000);
        await set(35_000, 0);
        // Net not reduced by what was refunded.
        await expect(set(6_000, 35_000)).rejects.toThrow(/shop_payout_ledger_net_refunded_check/);
        // More refunded than gross less deductions (net would be negative).
        await expect(set(36_000, -1_000)).rejects.toThrow(/shop_payout_ledger_net_refunded_check/);
        // A negative refunded amount cannot be used to raise the net.
        await expect(set(-1, 35_001)).rejects.toThrow(/shop_payout_ledger_net_refunded_check/);
        await expect(
          pool.query("update shop_payout_ledger set net_pence = 1 where id = $1", [payout]),
        ).rejects.toThrow(/shop_payout_ledger_net_refunded_check/);
      });
    });

    it("allows one adjustment per refund per payout", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const [payoutA, payoutB] = [await insertPayout(pool), await insertPayout(pool)];
        const [refundA, refundB] = [await insertRefund(pool), await insertRefund(pool)];

        await insertAdjustment(pool, payoutA as string, refundA);
        await expect(insertAdjustment(pool, payoutA as string, refundA)).rejects.toThrow(
          /shop_payout_refund_adjustment_payout_refund_uid/,
        );
        // The same refund on another payout, and another refund on the same payout, are fine.
        await insertAdjustment(pool, payoutB as string, refundA);
        await insertAdjustment(pool, payoutA as string, refundB);
      });
    });

    it("makes the split add up to the share, for the split in force and for the default", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const payout = await insertPayout(pool);
        const reviewed = { status: "reviewed", reviewedBy: "staff-1", reviewedAt: "2026-12-15" };
        const fresh = async (row: Row) =>
          insertAdjustment(pool, payout, await insertRefund(pool), row);

        await fresh({ ...reviewed, split: [4_000, 1_500, 500] });
        await fresh({ ...reviewed, split: [0, 0, 6_000] });
        await expect(fresh({ ...reviewed, split: [4_000, 1_500, 499] })).rejects.toThrow(
          /shop_payout_refund_adjustment_split_check/,
        );
        await expect(fresh({ ...reviewed, split: [6_000, 1, 0] })).rejects.toThrow(
          /shop_payout_refund_adjustment_split_check/,
        );
        await expect(fresh({ defaults: [3_000, 2_000, 0] })).rejects.toThrow(
          /shop_payout_refund_adjustment_default_split_check/,
        );
        // No default at all is allowed (a refund whose purpose is not known); a part of one is not.
        await fresh({ defaults: null });
        await expect(fresh({ defaults: [6_000, 0, null as unknown as number] })).rejects.toThrow(
          /shop_payout_refund_adjustment_default_split_check/,
        );
      });
    });

    it("refuses a negative amount and a share of nothing", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const payout = await insertPayout(pool);
        const fresh = async (row: Row) =>
          insertAdjustment(pool, payout, await insertRefund(pool), row);

        await expect(fresh({ share: 0, defaults: [0, 0, 0] })).rejects.toThrow(
          /shop_payout_refund_adjustment_share_check/,
        );
        await expect(fresh({ defaults: [7_000, -1_000, 0] })).rejects.toThrow(
          /shop_payout_refund_adjustment_amounts_check/,
        );
        await expect(
          fresh({
            status: "reviewed",
            reviewedBy: "s",
            reviewedAt: "2026-12-15",
            split: [7_000, -1_000, 0],
          }),
        ).rejects.toThrow(/shop_payout_refund_adjustment_amounts_check/);
      });
    });

    it("sets who reviewed and when together, and only on a reviewed adjustment", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const payout = await insertPayout(pool);
        const fresh = async (row: Row) =>
          insertAdjustment(pool, payout, await insertRefund(pool), row);
        const split: [number, number, number] = [6_000, 0, 0];

        await fresh({
          status: "reviewed",
          reviewedBy: "staff-1",
          reviewedAt: "2026-12-15",
          note: "Damaged",
          split,
        });
        await fresh({ status: "reviewed", reviewedBy: "staff-1", reviewedAt: "2026-12-15", split });
        // One without the other.
        await expect(
          fresh({ status: "reviewed", reviewedBy: "staff-1", reviewedAt: null, split }),
        ).rejects.toThrow(/shop_payout_refund_adjustment_reviewed_check/);
        await expect(
          fresh({ status: "reviewed", reviewedBy: null, reviewedAt: "2026-12-15", split }),
        ).rejects.toThrow(/shop_payout_refund_adjustment_reviewed_check/);
        // Review fields on an adjustment that is not reviewed.
        for (const status of [
          "to_review",
          "applied",
          "void",
          "waiting_for_refund",
          "refund_failed",
        ]) {
          await expect(
            fresh({ status, reviewedBy: "staff-1", reviewedAt: "2026-12-15", split }),
          ).rejects.toThrow(/shop_payout_refund_adjustment_reviewed_check/);
        }
        await expect(fresh({ status: "to_review", note: "stray" })).rejects.toThrow(
          /shop_payout_refund_adjustment_reviewed_check/,
        );
      });
    });

    it("makes a reviewed adjustment carry who reviewed it, and a final one carry its split", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const payout = await insertPayout(pool);
        const fresh = async (row: Row) =>
          insertAdjustment(pool, payout, await insertRefund(pool), row);
        const split: [number, number, number] = [6_000, 0, 0];

        // Reviewed without a reviewer or time.
        await expect(fresh({ status: "reviewed", split })).rejects.toThrow(
          /shop_payout_refund_adjustment_reviewed_check/,
        );
        // Reviewed or applied without the split in force.
        await expect(
          fresh({ status: "reviewed", reviewedBy: "staff-1", reviewedAt: "2026-12-15" }),
        ).rejects.toThrow(/shop_payout_refund_adjustment_final_split_check/);
        await expect(fresh({ status: "applied" })).rejects.toThrow(
          /shop_payout_refund_adjustment_final_split_check/,
        );
        // Applied with its split, and a hold that is still open without one.
        await fresh({ status: "applied", split });
        await fresh({ status: "to_review" });
      });
    });

    it("knows only the listed statuses and the one reopened reason", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const payout = await insertPayout(pool);
        const fresh = async (row: Row) =>
          insertAdjustment(pool, payout, await insertRefund(pool), row);

        for (const status of ["waiting_for_refund", "refund_failed", "to_review", "void"]) {
          await fresh({ status });
        }
        await fresh({ status: "applied", split: [6_000, 0, 0] });
        await fresh({ reopened: "refund_reversed" });
        await expect(fresh({ status: "paid" })).rejects.toThrow(/invalid input value for enum/);
        await expect(fresh({ reopened: "other" })).rejects.toThrow(
          /shop_payout_refund_adjustment_reopened_reason_check/,
        );
      });
    });

    it("refuses a payout or a refund that does not exist, and deleting one that has an adjustment", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const payout = await insertPayout(pool);
        const refund = await insertRefund(pool);
        const insert = (p: string, r: string) =>
          pool.query(
            `insert into shop_payout_refund_adjustment (payout_id, refund_id, share_pence, status)
           values ($1, $2, 100, 'to_review')`,
            [p, r],
          );

        await expect(insert(randomUUID(), refund)).rejects.toThrow(/payout_id_fk/);
        await expect(insert(payout, randomUUID())).rejects.toThrow(/refund_id_fk/);
        await insert(payout, refund);
        await expect(
          pool.query("delete from shop_payout_ledger where id = $1", [payout]),
        ).rejects.toThrow(/payout_id_fk/);
        await expect(pool.query("delete from shop_refund where id = $1", [refund])).rejects.toThrow(
          /refund_id_fk/,
        );
      });
    });

    it("indexes only the statuses that hold a payout", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const { rows } = await pool.query<{ indexdef: string }>(
          `select indexdef from pg_indexes
          where indexname = 'shop_payout_refund_adjustment_holding_idx'`,
        );
        expect(rows).toHaveLength(1);
        const def = rows[0]?.indexdef ?? "";
        for (const status of ["waiting_for_refund", "refund_failed", "to_review"]) {
          expect(def).toContain(status);
        }
        for (const status of ["reviewed", "applied", "void"]) {
          expect(def).not.toMatch(new RegExp(`'${status}'`));
        }
      });
    });

    it("rolls back cleanly, refuses while data would be lost, and can be applied again", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        const payout = await insertPayout(pool);
        const refund = await insertRefund(pool);
        await insertAdjustment(pool, payout, refund);

        await expect(pool.query(rollback)).rejects.toThrow(/refund adjustments are recorded/);
        await pool.query("delete from shop_payout_refund_adjustment");
        await pool.query("update shop_payout_ledger set refunded_pence = 100, net_pence = 39900");
        await expect(pool.query(rollback)).rejects.toThrow(/refunded amounts are recorded/);
        await pool.query("update shop_payout_ledger set refunded_pence = 0, net_pence = 40000");

        await pool.query(rollback);
        expect(
          (await pool.query("select to_regclass('shop_payout_refund_adjustment') as t")).rows[0],
        ).toEqual({
          t: null,
        });
        const columns = await pool.query(
          `select 1 from information_schema.columns
          where (table_name, column_name) in
            (('shop_payout_ledger', 'refunded_pence'), ('shop_refund', 'purpose'))`,
        );
        expect(columns.rowCount).toBe(0);
        const ledger = await pool.query(
          "select 1 from drizzle.__drizzle_migrations where created_at = $1",
          [WHEN_0437],
        );
        expect(ledger.rowCount).toBe(0);
        expect(
          (await pool.query("select count(*)::int as n from shop_payout_ledger")).rows[0],
        ).toEqual({
          n: 1,
        });

        await pool.query(rollback);
        await runMigrationsPerTransactionThrough(pool, WHEN_0437);
        await insertAdjustment(pool, payout, refund);
      });
    });
  },
);

/** Rows as the shop wrote them before 0437 (no refunded or purpose column). */
async function insertPayoutBefore(pool: Pool): Promise<string> {
  const id = randomUUID();
  await withTriggersOff(pool, (client) =>
    client.query(
      `insert into shop_payout_ledger
       (id, order_line_id, owner_party_id, gross_pence, deductions_pence, net_pence, payout_due_at)
     values ($1, $2, $3, 40000, 0, 40000, now())`,
      [id, randomUUID(), randomUUID()],
    ),
  );
  return id;
}

async function insertRefundBefore(pool: Pool): Promise<string> {
  const id = randomUUID();
  await withTriggersOff(pool, (client) =>
    client.query(
      `insert into shop_refund (id, order_id, amount_pence, idempotency_key, requested_by_subject_id)
     values ($1, $2, 6000, $3, 'staff-1')`,
      [id, randomUUID(), `key-${id}`],
    ),
  );
  return id;
}

/**
 * Runs one statement with triggers and foreign keys off. The setting is per connection, so it is
 * set, used and reset on a single checked-out client, and reset even when the statement fails.
 */
async function withTriggersOff<T>(pool: Pool, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("set session_replication_role = replica");
    return await run(client);
  } finally {
    try {
      await client.query("set session_replication_role = origin");
    } finally {
      client.release();
    }
  }
}
