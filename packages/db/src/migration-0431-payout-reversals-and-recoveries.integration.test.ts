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
const rollback = readFileSync(join(__dirname, "../drizzle/0431_rollback.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(join(__dirname, "../drizzle/meta/_journal.json"), "utf8"),
) as { entries: { tag: string; when: number }[] };
const at = journal.entries.findIndex((e) => e.tag === "0431_payout_reversals_and_recoveries");
/** The journal times of the migration before 0431, and of 0431 itself. */
const THROUGH_BEFORE = journal.entries[at - 1]?.when ?? 0;
const WHEN_0431 = journal.entries[at]?.when ?? 0;

async function ledgerEntries(pool: import("pg").Pool): Promise<number[]> {
  const { rows } = await pool.query<{ created_at: string }>(
    "select created_at from drizzle.__drizzle_migrations where created_at = $1",
    [WHEN_0431],
  );
  return rows.map((r) => Number(r.created_at));
}

async function seed(pool: import("pg").Pool) {
  const user = `m0431-${Math.random().toString(36).slice(2)}`;
  await pool.query(
    `insert into "user" (id, name, email, created_at, updated_at) values ($1, 'M', $2, now(), now())`,
    [user, `${user}@integration.test`],
  );
  const entity = (
    await pool.query<{ id: string }>(
      `insert into legal_entity (kind, subkind, display_name, created_by_user_id)
       values ('individual', 'private_collector', 'M0431', $1) returning id`,
      [user],
    )
  ).rows[0]?.id;
  const payout = (
    await pool.query<{ id: string }>(
      `insert into payout (legal_entity_id, period_start, period_end, gross_amount, platform_fee,
                           stripe_fee, net_amount, status)
       values ($1, now() - interval '1 day', now(), 10, 0, 0, 10, 'paid') returning id`,
      [entity],
    )
  ).rows[0]?.id;
  const disbursement = (
    await pool.query<{ id: string }>(
      `insert into payout_disbursement (payout_id, method, status, amount_minor, stripe_transfer_id)
       values ($1, 'stripe', 'created', 1000, 'tr_m0431') returning id`,
      [payout],
    )
  ).rows[0]?.id;
  return { user, entity, payout, disbursement };
}

describe.skipIf(!migrationUrl)(
  "migration 0431 payout reversals and recoveries",
  { timeout: 180_000 },
  () => {
    it("keeps a Stripe reversal once, and refuses an amount of zero", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        const { disbursement } = await seed(pool);
        const add = (reversal: string, amount: number) =>
          pool.query(
            `insert into payout_disbursement_reversal (disbursement_id, stripe_reversal_id, amount_minor)
             values ($1, $2, $3)`,
            [disbursement, reversal, amount],
          );
        await add("trr_1", 300);
        await expect(add("trr_1", 300)).rejects.toThrow(/payout_disbursement_reversal_stripe_uidx/);
        await expect(add("trr_2", 0)).rejects.toThrow(/payout_disbursement_reversal_amount_check/);
      });
    });

    it("keeps money received once per seller and reference, whatever its case", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        const { user, entity, payout } = await seed(pool);
        const add = (reference: string, method = "bank_transfer", other: string | null = null) =>
          pool.query(
            `insert into payout_recovery (legal_entity_id, payout_id, amount_minor, received_on, method,
                    method_other, reference, recorded_by_user_id)
             values ($1, $2, 100, '2026-12-01', $3, $4, $5, $6)`,
            [entity, payout, method, other, reference, user],
          );
        await add("FPS-0001");
        await expect(add("fps-0001")).rejects.toThrow(/payout_recovery_reference_uidx/);
        await expect(add("ab")).rejects.toThrow(/payout_recovery_reference_check/);
        await expect(add("FPS-0002", "other")).rejects.toThrow(/payout_recovery_method_check/);
        await add("FPS-0003", "other", "Cash in the office");
      });
    });

    it("takes a recovery line with no payment, and a request only in a state its settling fits", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        const { user, payout, disbursement } = await seed(pool);
        await pool.query(
          `insert into payout_line (payout_id, amount, kind, note) values ($1, 10, 'recovery', 'x')`,
          [payout],
        );
        await expect(
          pool.query(`insert into payout_line (payout_id, amount, kind) values ($1, 10, 'sale')`, [
            payout,
          ]),
        ).rejects.toThrow(/payout_line_payment_required/);
        const request = (status: string, reversal: string | null, settled: boolean, key: string) =>
          pool.query(
            `insert into payout_reversal_request (disbursement_id, amount_minor, requested_by_user_id,
                    idempotency_key, status, stripe_reversal_id, settled_at)
             values ($1, 100, $2, $3, $4, $5, ${settled ? "now()" : "null"})`,
            [disbursement, user, key, status, reversal],
          );
        await request("open", null, false, "k1");
        await expect(request("open", null, false, "k1")).rejects.toThrow(
          /payout_reversal_request_key_uidx/,
        );
        await expect(request("settled", null, true, "k2")).rejects.toThrow(
          /payout_reversal_request_status_check/,
        );
        await expect(request("open", null, true, "k3")).rejects.toThrow(
          /payout_reversal_request_status_check/,
        );
        await request("settled", "trr_x", true, "k4");
        await request("cancelled", null, true, "k5");
        // Settled and cancelled are final; an open request may still be settled.
        await expect(
          pool.query(
            "update payout_reversal_request set status = 'open', settled_at = null where idempotency_key = 'k4'",
          ),
        ).rejects.toThrow(/does not change/);
        await expect(
          pool.query(
            "update payout_reversal_request set stripe_reversal_id = 'trr_y' where idempotency_key = 'k5'",
          ),
        ).rejects.toThrow(/does not change/);
        await pool.query(
          "update payout_reversal_request set status = 'settled', stripe_reversal_id = 'trr_z', settled_at = now() where idempotency_key = 'k1'",
        );
      });
    });

    it("marks a recorded reversal as counted before, off by default", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        const { disbursement } = await seed(pool);
        await pool.query(
          `insert into payout_disbursement_reversal (disbursement_id, stripe_reversal_id, amount_minor)
           values ($1, 'trr_flag', 100)`,
          [disbursement],
        );
        const { rows } = await pool.query(
          "select legacy from payout_disbursement_reversal where stripe_reversal_id = 'trr_flag'",
        );
        expect(rows[0]?.legacy).toBe(false);
      });
    });

    it("lets a line be held for a recovery, and still refuses an unknown cause", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        const { entity } = await seed(pool);
        const hold = (cause: string) =>
          pool.query(
            `insert into payout_line (payout_id, amount, kind, held_at, held_reason, held_cause,
                    held_legal_entity_id)
             values (null, 10, 'reversal', now(), 'waiting', $1, $2)`,
            [cause, entity],
          );
        await hold("recovery");
        await expect(hold("whim")).rejects.toThrow(/payout_line_location_ck/);
      });
    });

    it("rolls back to the state before, and applies again", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        await pool.query(rollback);
        expect(await ledgerEntries(pool)).toEqual([]);
        const gone = await pool.query(
          `select 1 from information_schema.tables
            where table_name in ('payout_disbursement_reversal', 'payout_recovery')`,
        );
        expect(gone.rowCount).toBe(0);
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        expect(await ledgerEntries(pool)).toEqual([WHEN_0431]);
      });
    });

    it("refuses to roll back while a reversal, a recovery or a held recovery line exists, changing nothing", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        const { disbursement } = await seed(pool);
        await pool.query(
          `insert into payout_disbursement_reversal (disbursement_id, stripe_reversal_id, amount_minor)
           values ($1, 'trr_keep', 100)`,
          [disbursement],
        );
        await expect(pool.query(rollback)).rejects.toThrow(/keep 0431/);
        expect(await ledgerEntries(pool)).toEqual([WHEN_0431]);
      });
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        const { user, entity, payout } = await seed(pool);
        await pool.query(
          `insert into payout_recovery (legal_entity_id, payout_id, amount_minor, received_on, method,
                  reference, recorded_by_user_id)
           values ($1, $2, 100, '2026-12-01', 'cheque', 'CHQ-0001', $3)`,
          [entity, payout, user],
        );
        await expect(pool.query(rollback)).rejects.toThrow(/keep 0431/);
      });
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        const { entity } = await seed(pool);
        await pool.query(
          `insert into payout_line (payout_id, amount, kind, held_at, held_reason, held_cause,
                  held_legal_entity_id)
           values (null, 10, 'reversal', now(), 'waiting', 'recovery', $1)`,
          [entity],
        );
        await expect(pool.query(rollback)).rejects.toThrow(/keep 0431/);
      });
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        const { payout } = await seed(pool);
        await pool.query(
          `insert into payout_line (payout_id, amount, kind) values ($1, 10, 'recovery')`,
          [payout],
        );
        await expect(pool.query(rollback)).rejects.toThrow(/keep 0431/);
      });
    });

    it("rolls back harmlessly where 0431 never ran", async () => {
      await withTemporaryDatabase(async (pool) => {
        await runMigrationsPerTransactionThrough(pool, THROUGH_BEFORE);
        await pool.query(rollback);
        await runMigrationsPerTransactionThrough(pool, WHEN_0431);
        expect(await ledgerEntries(pool)).toEqual([WHEN_0431]);
      });
    });
  },
);
