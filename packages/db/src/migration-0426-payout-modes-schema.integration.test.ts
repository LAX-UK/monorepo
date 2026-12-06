import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import {
  runMigrationsPerTransaction,
  runMigrationsPerTransactionThrough,
} from "./migrate-runner.js";
import { applyPayoutModesBackfill, reportPayoutModesBackfill } from "./payout-modes-backfill.js";
import {
  migrationTestDatabaseUrl as migrationUrl,
  withTemporaryDatabase,
} from "./testing/temporary-database.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rollback = readFileSync(join(__dirname, "../drizzle/0426_rollback.sql"), "utf8");
/** The journal time of 0425, the migration before 0426. */
const THROUGH_0425 = 1814961600000;
const WHEN_0426 = 1815048000000;

type World = {
  staffA: string;
  staffB: string;
  sellerId: string;
  buyerId: string;
  saleId: string;
};

async function seedWorld(pool: pg.Pool): Promise<World> {
  const staffA = `m0426-${randomUUID()}`;
  const staffB = `m0426-${randomUUID()}`;
  for (const id of [staffA, staffB]) {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, $1, $2, true, now(), now())`,
      [id, `${id}@integration.test`],
    );
  }
  const one = async (text: string, values: unknown[]) =>
    ((await pool.query<{ id: string }>(text, values)).rows[0] as { id: string }).id;
  const sellerId = await one(
    `insert into legal_entity (kind, subkind, display_name, created_by_user_id)
     values ('organisation', 'gallery', 'Seller', $1) returning id`,
    [staffA],
  );
  const buyerId = await one(
    `insert into legal_entity (kind, subkind, display_name, created_by_user_id)
     values ('individual', 'private_collector', 'Buyer', $1) returning id`,
    [staffA],
  );
  const saleId = await one(
    `insert into sale (title, start_time, end_time, created_by_legal_entity_id)
     values ('Sale', now(), now() + interval '1 day', $1) returning id`,
    [sellerId],
  );
  return { staffA, staffB, sellerId, buyerId, saleId };
}

async function seedPayment(pool: pg.Pool, world: World): Promise<string> {
  const lot = (
    await pool.query<{ id: string }>(
      `insert into lot (sale_id, title, auction_type, starting_price, current_price, start_time, end_time, seller_legal_entity_id)
       values ($1, 'Lot', 'english', 0, 0, now(), now() + interval '1 day', $2) returning id`,
      [world.saleId, world.sellerId],
    )
  ).rows[0] as { id: string };
  return (
    (
      await pool.query<{ id: string }>(
        `insert into payment (lot_id, buyer_id, buyer_legal_entity_id, seller_legal_entity_id, amount, platform_fee)
         values ($1, $2, $3, $4, 102500, 5125) returning id`,
        [lot.id, world.staffA, world.buyerId, world.sellerId],
      )
    ).rows[0] as { id: string }
  ).id;
}

type PayoutSeed = {
  status?: string;
  net?: string;
  transferId?: string | null;
  failureReason?: string | null;
  statementUrl?: string | null;
  createdAt?: string;
};

async function seedPayout(pool: pg.Pool, world: World, seed: PayoutSeed = {}): Promise<string> {
  const net = seed.net ?? "100.00";
  return (
    (
      await pool.query<{ id: string }>(
        `insert into payout (legal_entity_id, period_start, period_end, gross_amount, platform_fee,
                             stripe_fee, net_amount, status, stripe_transfer_id, failure_reason,
                             statement_url, processed_at, created_at)
         values ($1, now() - interval '2 day', now() - interval '1 day', $2, 0, 0, $2, $3, $4, $5, $6,
                 case when $3 in ('paid', 'in_transit') then now() - interval '1 day' end,
                 coalesce($7::timestamptz, now()))
         returning id`,
        [
          world.sellerId,
          net,
          seed.status ?? "scheduled",
          seed.transferId ?? null,
          seed.failureReason ?? null,
          seed.statementUrl ?? null,
          seed.createdAt ?? null,
        ],
      )
    ).rows[0] as { id: string }
  ).id;
}

async function seedAdjustment(
  pool: pg.Pool,
  world: World,
  payoutId: string,
  amount = "10.00",
): Promise<string> {
  return (
    (
      await pool.query<{ id: string }>(
        `insert into payout_line (payout_id, amount, kind, created_by_user_id, note)
         values ($1, $2, 'adjustment', $3, 'correction') returning id`,
        [payoutId, amount, world.staffA],
      )
    ).rows[0] as { id: string }
  ).id;
}

/** The SQLSTATE a statement is refused with, so one refusal does not abort the next probe. */
async function refusedWith(pool: pg.Pool, text: string, values: unknown[] = []): Promise<string> {
  try {
    await pool.query(text, values);
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
  return "none";
}

async function ledgerEntries(pool: pg.Pool): Promise<number[]> {
  const { rows } = await pool.query<{ created_at: string }>(
    "select created_at from drizzle.__drizzle_migrations where created_at = $1",
    [WHEN_0426],
  );
  return rows.map((r) => Number(r.created_at));
}

/** The report runs in one read-only snapshot, so it needs one connection rather than the pool. */
async function reportBackfill(pool: pg.Pool) {
  const client = await pool.connect();
  try {
    return await reportPayoutModesBackfill(client);
  } finally {
    client.release();
  }
}

/** The backfill runs a transaction, so it needs one connection rather than the pool. */
async function applyBackfill(pool: pg.Pool) {
  const client = await pool.connect();
  try {
    return await applyPayoutModesBackfill(client);
  } finally {
    client.release();
  }
}

const CHECK = "23514";
const UNIQUE = "23505";

describe.skipIf(!migrationUrl)("migration 0426 payout modes schema", { timeout: 240_000 }, () => {
  it("leaves every legacy payout and line as it was, valid under each new check", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0425);
      const world = await seedWorld(pool);
      const statuses = [
        "scheduled",
        "in_transit",
        "paid",
        "failed",
        "reversed",
        "clawback_pending",
        "transfer_blocked",
      ];
      const ids: string[] = [];
      for (const status of statuses) {
        ids.push(
          await seedPayout(pool, world, {
            status,
            transferId: status === "scheduled" ? null : `tr_${status.replaceAll("_", "")}`,
            net: status === "clawback_pending" ? "-30.00" : "100.00",
          }),
        );
      }
      // A zero-net paid payout, an old hand-marked one, and a payout paid with no transfer ID.
      ids.push(await seedPayout(pool, world, { status: "paid", net: "0.00" }));
      ids.push(await seedPayout(pool, world, { status: "paid", transferId: "bank ref 7781" }));
      ids.push(await seedPayout(pool, world, { status: "paid" }));
      const payment = await seedPayment(pool, world);
      await pool.query(
        `insert into payout_line (payout_id, payment_id, amount, kind) values ($1, $2, '100.00', 'sale')`,
        [ids[0], payment],
      );
      await seedAdjustment(pool, world, ids[0] as string);
      const before = await pool.query(
        "select id, status, net_amount, stripe_transfer_id from payout order by id",
      );

      await runMigrationsPerTransaction(pool);

      const after = await pool.query(
        "select id, status, net_amount, stripe_transfer_id from payout order by id",
      );
      expect(after.rows).toEqual(before.rows);
      const lines = await pool.query(
        `select count(*)::int as n,
                count(*) filter (where payout_id is not null and held_at is null)::int as on_payout
           from payout_line`,
      );
      expect(lines.rows[0]).toEqual({ n: 2, on_payout: 2 });
      const unvalidated = await pool.query<{ conname: string }>(
        `select conname from pg_constraint
          where conrelid in ('payout'::regclass, 'payout_line'::regclass, 'bid_finance_setting'::regclass)
            and not convalidated`,
      );
      expect(unvalidated.rows).toEqual([]);
      const classified = await pool.query(
        "select count(*)::int as n from payout where paid_method is not null",
      );
      expect(classified.rows[0]).toEqual({ n: 0 });
    });
  });

  it("adds the payout settings with their defaults and leaves the holds, start and accounts unset", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const { rows } = await pool.query<{ key: string; value: string }>(
        "select key, value from bid_finance_setting order by key",
      );
      const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      expect(settings).toMatchObject({
        commission_vat_treatment: "standard",
        payout_automatic_enabled: "off",
        payout_default_method: "stripe",
        payout_four_eyes_threshold_minor: "1000000",
        payout_batch_threshold_minor: "1000000",
        payout_automatic_cap_minor: "500000",
        payout_recovery_task_days: "30",
        payout_settlement_period_business_days: "10",
        payout_pay_by_alert_business_days: "2",
        payout_proof_rule: "at_or_above_threshold",
        payout_automatic_run_day: "monday",
        payout_automatic_run_time: "10:00",
      });
      for (const unset of [
        "payout_hold_days_stripe",
        "payout_hold_days_recorded_bank_transfer",
        "payout_hold_days_private_sale_bank_reference",
        "payout_settlement_start",
        "payout_paid_from_accounts",
      ]) {
        expect(settings, unset).not.toHaveProperty(unset);
      }
      const insert = (key: string, value: string) =>
        refusedWith(pool, "insert into bid_finance_setting (key, value) values ($1, $2)", [
          key,
          value,
        ]);
      expect(await insert("payout_unknown_key", "1")).toBe(CHECK);
      expect(await insert("payout_hold_days_stripe", "-1")).toBe(CHECK);
      expect(await insert("payout_hold_days_stripe", "three")).toBe(CHECK);
      expect(await insert("payout_settlement_start", "someday")).toBe(CHECK);
      expect(await insert("payout_automatic_run_time", "25:00")).toBe(CHECK);
      expect(await insert("payout_hold_days_stripe", "3")).toBe("none");
      expect(await insert("payout_settlement_start", "cleared_date")).toBe("none");
    });
  });

  it("keeps the writes the previous release still makes valid, on fresh and backfilled payouts", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0425);
      const world = await seedWorld(pool);
      const paid = await seedPayout(pool, world, { status: "paid", transferId: "tr_old1" });
      await runMigrationsPerTransaction(pool);
      await applyBackfill(pool);

      // The previous release moves a scheduled payout to paid with a transfer ID and no method...
      const fresh = await seedPayout(pool, world);
      await seedAdjustment(pool, world, fresh);
      await pool.query("update payout set status = 'in_transit' where id = $1", [fresh]);
      await pool.query(
        "update payout set status = 'paid', stripe_transfer_id = 'tr_old2', processed_at = now() where id = $1",
        [fresh],
      );
      // ...retries a failed one...
      const failed = await seedPayout(pool, world, { status: "failed", failureReason: "refused" });
      await pool.query(
        "update payout set status = 'in_transit', failure_reason = null where id = $1",
        [failed],
      );
      expect(
        await refusedWith(pool, "update payout set status = 'paid' where id = $1", [failed]),
      ).toBe("none");
      // ...and reverses a payout the backfill classified, or deletes one with its lines.
      const classified = await pool.query<{ paid_method: string }>(
        "select paid_method from payout where id = $1",
        [paid],
      );
      expect(classified.rows[0]?.paid_method).toBe("stripe");
      expect(
        await refusedWith(pool, "update payout set status = 'reversed' where id = $1", [paid]),
      ).toBe("none");
      // ...and deletes a payout with its lines.
      expect(await refusedWith(pool, "delete from payout where id = $1", [fresh])).toBe("none");
      const lines = await pool.query("select 1 from payout_line");
      expect(lines.rows).toEqual([]);
    });
  });

  it("refuses a payout method that does not fit, and the new statuses only where allowed", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const world = await seedWorld(pool);
      const scheduled = await seedPayout(pool, world);
      const paid = await seedPayout(pool, world, { status: "paid" });
      const setMethod = (id: string, method: string) =>
        refusedWith(pool, "update payout set paid_method = $2 where id = $1", [id, method]);
      expect(await setMethod(paid, "stripe")).toBe("none");
      expect(await setMethod(paid, "outside_stripe")).toBe("none");
      expect(await setMethod(paid, "none")).toBe("none");
      expect(await setMethod(paid, "cash")).toBe(CHECK);
      // A method belongs to a paid or reversed payout, never an open one.
      expect(await setMethod(scheduled, "stripe")).toBe(CHECK);
      for (const status of ["sending", "void"]) {
        expect(
          await refusedWith(pool, "update payout set status = $2 where id = $1", [
            scheduled,
            status,
          ]),
        ).toBe("none");
      }
      expect(
        await refusedWith(pool, "update payout set status = 'lost' where id = $1", [scheduled]),
      ).toBe(CHECK);
    });
  });

  it("holds a line for the seller's next payout, never both on a payout and held", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const world = await seedWorld(pool);
      const payout = await seedPayout(pool, world);
      const payment = await seedPayment(pool, world);
      const insertLine = (patch: Record<string, unknown>) => {
        const row = {
          payout_id: null,
          payment_id: payment,
          amount: "5.00",
          kind: "refund",
          held_at: new Date(),
          held_reason: "Dispute opened on lot 17",
          held_cause: "dispute",
          held_legal_entity_id: world.sellerId,
          ...patch,
        };
        const columns = Object.keys(row);
        return refusedWith(
          pool,
          `insert into payout_line (${columns.map((c) => `"${c}"`).join(", ")}) values (${columns
            .map((_, i) => `$${i + 1}`)
            .join(", ")})`,
          Object.values(row),
        );
      };
      expect(await insertLine({})).toBe("none");
      // Never both, never neither, and held needs its whole set of fields.
      expect(await insertLine({ payout_id: payout })).toBe(CHECK);
      expect(
        await insertLine({
          held_at: null,
          held_reason: null,
          held_cause: null,
          held_legal_entity_id: null,
        }),
      ).toBe(CHECK);
      expect(await insertLine({ held_reason: null })).toBe(CHECK);
      expect(await insertLine({ held_cause: "mood" })).toBe(CHECK);
      expect(await insertLine({ held_cause: null })).toBe(CHECK);
      expect(await insertLine({ held_legal_entity_id: null })).toBe(CHECK);
      // The same payment and kind is held once per seller, as it is once per payout.
      expect(await insertLine({})).toBe(UNIQUE);
      // A repeated webhook on a held line adds nothing.
      expect(await insertLine({ kind: "dispute", source_event_id: "evt_1" })).toBe("none");
      expect(await insertLine({ kind: "dispute", source_event_id: "evt_1" })).toBe(UNIQUE);
      expect(await insertLine({ kind: "dispute", source_event_id: "evt_2" })).toBe(UNIQUE);
      // Even with no payment, a held line is kept to one per event.
      expect(
        await insertLine({ kind: "reversal", payment_id: null, source_event_id: "evt_r" }),
      ).toBe("none");
      expect(
        await insertLine({ kind: "reversal", payment_id: null, source_event_id: "evt_r" }),
      ).toBe(UNIQUE);
      // A held line rejoins a payout in one statement, passing to the other set of indexes.
      const rejoin = await refusedWith(
        pool,
        `update payout_line set payout_id = $1, held_at = null, held_reason = null,
                held_cause = null, held_legal_entity_id = null
          where payout_id is null and kind = 'refund'`,
        [payout],
      );
      expect(rejoin).toBe("none");
      // Clearing dates: a pay-by date needs the dates it comes from, in order.
      const dates = (patch: {
        paid: string | null;
        cleared: string | null;
        payBy: string | null;
      }) =>
        refusedWith(
          pool,
          `update payout_line set paid_on = $1::date, cleared_on = $2::date, pay_by = $3::date
            where kind = 'refund'`,
          [patch.paid, patch.cleared, patch.payBy],
        );
      expect(await dates({ paid: "2026-12-01", cleared: "2026-12-04", payBy: "2026-12-15" })).toBe(
        "none",
      );
      expect(await dates({ paid: null, cleared: null, payBy: "2026-12-15" })).toBe(CHECK);
      expect(await dates({ paid: "2026-12-04", cleared: "2026-12-01", payBy: null })).toBe(CHECK);
    });
  });

  it("records one money movement per line and one live hand payment per payout", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const world = await seedWorld(pool);
      const payout = await seedPayout(pool, world);
      const line = await seedAdjustment(pool, world, payout);
      const insert = (patch: Record<string, unknown>) => {
        const row = {
          payout_id: payout,
          method: "stripe",
          status: "pending",
          amount_minor: 1000,
          ...patch,
        };
        const columns = Object.keys(row);
        return refusedWith(
          pool,
          `insert into payout_disbursement (${columns.map((c) => `"${c}"`).join(", ")}) values (${columns
            .map((_, i) => `$${i + 1}`)
            .join(", ")})`,
          Object.values(row),
        );
      };
      expect(
        await insert({ line_id: line, idempotency_key: "k1", stripe_transfer_id: "tr_1" }),
      ).toBe("none");
      // A line has one transfer that exists or may exist; a refused one frees it for a retry.
      expect(await insert({ line_id: line, idempotency_key: "k2" })).toBe(UNIQUE);
      expect(await insert({ line_id: line, status: "failed", idempotency_key: "k3" })).toBe("none");
      expect(await insert({ idempotency_key: "k1" })).toBe(UNIQUE);
      expect(await insert({ stripe_transfer_id: "tr_1" })).toBe(UNIQUE);
      expect(await insert({ status: "paid" })).toBe(CHECK);
      expect(await insert({ method: "cash" })).toBe(CHECK);
      expect(await insert({ amount_minor: -1 })).toBe(CHECK);
      expect(await insert({ reversed_amount_minor: 2000 })).toBe(CHECK);
      expect(await insert({ currency: "EUR" })).toBe(CHECK);

      const hand = {
        method: "outside_stripe",
        status: "created",
        paid_on: "2026-12-03",
        outside_method: "bank_transfer",
        reference: "HL-0312-7781",
        paid_from_account: "operating",
        bank_details_checked: true,
        recorded_by_user_id: world.staffA,
      };
      expect(await insert({ ...hand, reference: "ab" })).toBe(CHECK);
      // Proof is a key into private storage, never an address or a path out of the folder.
      expect(await insert({ ...hand, proof_object_key: "https://files.test/p.pdf" })).toBe(CHECK);
      expect(await insert({ ...hand, proof_object_key: "../p.pdf" })).toBe(CHECK);
      expect(await insert({ ...hand, bank_details_checked: false })).toBe(CHECK);
      expect(await insert({ ...hand, outside_method: "other" })).toBe(CHECK);
      expect(
        await insert({ ...hand, outside_method: "other", outside_method_other: "Courier" }),
      ).toBe("none");
      // One payment by hand in force per payout; undoing it keeps the row and frees the slot.
      expect(await insert(hand)).toBe(UNIQUE);
      await pool.query(
        `update payout_disbursement set voided_at = now(), voided_by_user_id = $1, void_reason = 'mistake'
          where method = 'outside_stripe'`,
        [world.staffB],
      );
      expect(await insert(hand)).toBe("none");
      // A Stripe transfer carries no hand-payment details, and a hand payment no transfer.
      expect(await insert({ reference: "HL-1" })).toBe(CHECK);
      expect(await insert({ ...hand, stripe_transfer_id: "tr_9" })).toBe(CHECK);
    });
  });

  it("asks a second person, for the way of paying approved and the figures approved", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const world = await seedWorld(pool);
      const payout = await seedPayout(pool, world);
      const line = await seedAdjustment(pool, world, payout);
      const request = (method: string | null) =>
        refusedWith(
          pool,
          `insert into payout_approval (payout_id, kind, method, approved_net_minor, approved_line_ids, requested_by_user_id)
           values ($1, 'payment', $2, 1000000, array[$3::uuid], $4)`,
          [payout, method, line, world.staffA],
        );
      expect(await request("outside_stripe")).toBe("none");
      expect(await request("outside_stripe")).toBe(UNIQUE);
      // One open payment approval per payout, whichever way of paying it was given for.
      expect(await request("stripe")).toBe(UNIQUE);
      expect(await request(null)).toBe(CHECK);
      expect(await request("cash")).toBe(CHECK);
      // The approver is never the requester.
      expect(
        await refusedWith(
          pool,
          `update payout_approval set approved_by_user_id = $1, approved_at = now(), approved_on = current_date
            where method = 'outside_stripe'`,
          [world.staffA],
        ),
      ).toBe(CHECK);
      expect(
        await refusedWith(
          pool,
          `update payout_approval set approved_by_user_id = $1, approved_at = now(), approved_on = current_date
            where method = 'outside_stripe'`,
          [world.staffB],
        ),
      ).toBe("none");
      // An approval is used or withdrawn, never both, and a used one frees the way for the next.
      expect(
        await refusedWith(
          pool,
          `update payout_approval set withdrawn_at = now(), withdrawn_by_user_id = $1, withdrawn_reason = 'changed'
            where method = 'outside_stripe'`,
          [world.staffB],
        ),
      ).toBe("none");
      expect(
        await refusedWith(
          pool,
          "update payout_approval set consumed_at = now() where method = 'outside_stripe'",
        ),
      ).toBe(CHECK);
      expect(await request("stripe")).toBe("none");
      // An adjustment approval is for one adjustment line, once while in force.
      const adjustment = () =>
        refusedWith(
          pool,
          `insert into payout_approval (payout_id, kind, line_id, requested_by_user_id)
           values ($1, 'adjustment', $2, $3)`,
          [payout, line, world.staffA],
        );
      expect(await adjustment()).toBe("none");
      expect(await adjustment()).toBe(UNIQUE);
    });
  });

  it("never lets a seller paid outside Stripe be paid automatically", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const world = await seedWorld(pool);
      const write = (method: string, automatic: boolean) =>
        refusedWith(
          pool,
          `insert into payout_seller_preference (legal_entity_id, pay_method, automatic)
           values ($1, $2, $3)
           on conflict (legal_entity_id) do update set pay_method = $2, automatic = $3`,
          [world.sellerId, method, automatic],
        );
      expect(await write("stripe", true)).toBe("none");
      expect(await write("outside_stripe", true)).toBe(CHECK);
      expect(await write("outside_stripe", false)).toBe("none");
      expect(await write("cash", false)).toBe(CHECK);
    });
  });

  it("keeps each statement as its own numbered document that is never changed", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const world = await seedWorld(pool);
      const payout = await seedPayout(pool, world, { status: "paid", transferId: "tr_s1" });
      const insert = (patch: Record<string, unknown>) => {
        const row = {
          payout_id: payout,
          legal_entity_id: world.sellerId,
          statement_number: "ST-1",
          storage_key: "statements/2026/ST-1.pdf",
          ...patch,
        };
        const columns = Object.keys(row);
        return refusedWith(
          pool,
          `insert into payout_statement (${columns.map((c) => `"${c}"`).join(", ")}) values (${columns
            .map((_, i) => `$${i + 1}`)
            .join(", ")})`,
          Object.values(row),
        );
      };
      expect(await insert({})).toBe("none");
      expect(await insert({ statement_number: "ST-2" })).toBe(UNIQUE);
      expect(await insert({ statement_number: "ST-1" })).toBe(UNIQUE);
      // A key, never an address or a path out of the folder.
      expect(
        await insert({ statement_number: "ST-3", storage_key: "https://files.test/a.pdf" }),
      ).toBe(CHECK);
      expect(await insert({ statement_number: "ST-4", storage_key: "../secrets" })).toBe(CHECK);
      expect(await insert({ statement_number: "ST-5", storage_key: "/abs/path" })).toBe(CHECK);
      // A change is a new document naming the one it relates to.
      const original = (
        await pool.query<{ id: string }>(
          "select id from payout_statement where statement_number = 'ST-1'",
        )
      ).rows[0]?.id;
      expect(
        await insert({
          statement_number: "ST-1-C",
          storage_key: "statements/2026/ST-1-C.pdf",
          relates_to_statement_id: original,
        }),
      ).toBe("none");
      // The seller on a statement is the payout's own seller, and a statement relates only to a
      // statement of the same payout. A wrong row could never be corrected, so it is refused.
      const other = await seedPayout(pool, world, { status: "paid", transferId: "tr_s2" });
      expect(
        await insert({
          statement_number: "ST-6",
          payout_id: other,
          legal_entity_id: world.buyerId,
        }),
      ).toBe("23503");
      expect(
        await insert({
          statement_number: "ST-7",
          payout_id: other,
          relates_to_statement_id: original,
        }),
      ).toBe("23503");
      expect(await insert({ statement_number: "ST-8", payout_id: other })).toBe("none");
      for (const text of [
        "update payout_statement set storage_key = 'statements/other.pdf'",
        "delete from payout_statement",
        "update payout_statement set legal_entity_id = legal_entity_id",
      ]) {
        expect(await refusedWith(pool, text), text).toBe("23001");
      }
    });
  });

  it("reports what the backfill would write, writes exactly that, and then finds nothing left", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0425);
      const world = await seedWorld(pool);
      const stripePaid = await seedPayout(pool, world, { status: "paid", transferId: "tr_a1" });
      // A Stripe reversal sets the payout reversed, adds a negative reversal line and works the
      // net out again from the lines: a full reversal leaves a net of zero, a partial one the rest.
      const stripeReversed = await seedPayout(pool, world, {
        status: "reversed",
        transferId: "tr_a2",
        net: "0.00",
      });
      const partlyReversed = await seedPayout(pool, world, {
        status: "reversed",
        transferId: "tr_a2b",
        net: "4700.00",
      });
      for (const [id, amount] of [
        [stripeReversed, "-5000.00"],
        [partlyReversed, "-300.00"],
      ] as const) {
        await pool.query(
          "insert into payout_line (payout_id, amount, kind) values ($1, $2, 'reversal')",
          [id, amount],
        );
      }
      const inTransit = await seedPayout(pool, world, {
        status: "in_transit",
        transferId: "tr_a3",
      });
      const zeroNet = await seedPayout(pool, world, { status: "paid", net: "0.00" });
      const zeroMarker = await seedPayout(pool, world, {
        status: "paid",
        net: "0.00",
        transferId: "zero_amount_skipped",
      });
      const byHand = await seedPayout(pool, world, { status: "paid", transferId: "BACS 12 Nov" });
      const noTransfer = await seedPayout(pool, world, { status: "paid", net: "250.00" });
      const odd = await seedPayout(pool, world, { status: "failed", transferId: "not-a-transfer" });
      const failedWithId = await seedPayout(pool, world, { status: "failed", transferId: "tr_a9" });
      const clawback = await seedPayout(pool, world, { status: "clawback_pending", net: "-30.00" });
      const withStatement = await seedPayout(pool, world, {
        status: "paid",
        transferId: "tr_a4",
        statementUrl: "https://files.example.test/statements/a.pdf",
      });
      await runMigrationsPerTransaction(pool);
      await pool.query(
        `insert into domain_events (aggregate_type, aggregate_id, event_type, payload, producer)
         values ('payout', $1, 'payout.paid', '{"via": "mark_paid"}'::jsonb, 'test')`,
        [stripePaid],
      );

      const report = await reportBackfill(pool);
      const byId = new Map(report.payouts.map((p) => [p.payoutId, p]));
      expect(byId.get(stripePaid)).toMatchObject({
        bucket: "stripe_transfer",
        addsDisbursement: true,
        setsPaidMethod: "stripe",
      });
      expect(byId.get(stripeReversed)).toMatchObject({
        addsDisbursement: true,
        setsPaidMethod: null,
        netMinor: 0,
        reversedMinor: 500000,
      });
      expect(byId.get(partlyReversed)).toMatchObject({
        addsDisbursement: true,
        netMinor: 470000,
        reversedMinor: 30000,
      });
      expect(byId.get(inTransit)).toMatchObject({ addsDisbursement: true, setsPaidMethod: null });
      expect(byId.get(zeroNet)).toMatchObject({
        bucket: "zero_net",
        addsDisbursement: false,
        setsPaidMethod: "none",
      });
      expect(byId.get(zeroMarker)).toMatchObject({ bucket: "zero_net", setsPaidMethod: "none" });
      expect(byId.get(byHand)).toMatchObject({
        bucket: "outside_text",
        addsDisbursement: true,
        setsPaidMethod: "outside_stripe",
      });
      expect(byId.get(noTransfer)).toMatchObject({ bucket: "unclassified", setsPaidMethod: null });
      expect(byId.get(odd)).toMatchObject({ bucket: "unclassified" });
      // A transfer ID on a payout that is not in transit, paid or reversed is listed, not written.
      expect(byId.get(failedWithId)).toMatchObject({
        bucket: "unclassified",
        addsDisbursement: false,
      });
      expect(byId.get(stripePaid)?.markedPaidByHand).toBe(true);
      expect(byId.get(withStatement)?.markedPaidByHand).toBe(false);
      expect(byId.has(clawback)).toBe(false);
      expect(report.clawbackPending).toEqual([{ payoutId: clawback, netMinor: -3000 }]);
      expect(report.statements.payoutsWithStoredAddress).toBe(1);
      expect(report.counts).toEqual({
        legacyStripeDisbursements: 5,
        legacyOutsideStripeDisbursements: 1,
        paidMethodStripe: 2,
        paidMethodOutsideStripe: 1,
        paidMethodNone: 2,
        unclassified: 3,
      });
      // A dry run writes nothing.
      expect((await pool.query("select 1 from payout_disbursement")).rows).toEqual([]);
      expect((await pool.query("select 1 from payout where paid_method is not null")).rows).toEqual(
        [],
      );

      const result = await applyBackfill(pool);
      // The per-payout list printed by --apply is the one the dry run showed.
      expect(result.payouts).toEqual(report.payouts);
      expect(result).toMatchObject({
        legacyStripeDisbursementsAdded: report.counts.legacyStripeDisbursements,
        legacyOutsideStripeDisbursementsAdded: report.counts.legacyOutsideStripeDisbursements,
        paidMethodsSet:
          report.counts.paidMethodStripe +
          report.counts.paidMethodOutsideStripe +
          report.counts.paidMethodNone,
      });
      const methods = await pool.query<{ id: string; paid_method: string | null }>(
        "select id, paid_method from payout where paid_method is not null",
      );
      expect(Object.fromEntries(methods.rows.map((r) => [r.id, r.paid_method]))).toEqual({
        [stripePaid]: "stripe",
        [withStatement]: "stripe",
        [zeroNet]: "none",
        [zeroMarker]: "none",
        [byHand]: "outside_stripe",
      });
      const movements = await pool.query(
        `select payout_id, method, amount_minor::int as amount_minor, reversed_amount_minor::int as reversed,
                stripe_transfer_id, reference, outside_method, legacy
           from payout_disbursement order by created_at, payout_id`,
      );
      expect(movements.rows).toHaveLength(6);
      expect(
        movements.rows.find((r: { payout_id: string }) => r.payout_id === stripeReversed),
      ).toMatchObject({ method: "stripe", amount_minor: 500000, reversed: 500000, legacy: true });
      expect(
        movements.rows.find((r: { payout_id: string }) => r.payout_id === partlyReversed),
      ).toMatchObject({ method: "stripe", amount_minor: 500000, reversed: 30000, legacy: true });
      expect(
        movements.rows.find((r: { payout_id: string }) => r.payout_id === byHand),
      ).toMatchObject({
        method: "outside_stripe",
        reference: "BACS 12 Nov",
        outside_method: "other",
        stripe_transfer_id: null,
        legacy: true,
      });
      // The rows no rule covers are left exactly as they were.
      for (const id of [noTransfer, odd, failedWithId]) {
        expect(
          (await pool.query("select 1 from payout_disbursement where payout_id = $1", [id])).rows,
        ).toEqual([]);
      }

      // Running it again changes nothing, and the report is empty of work.
      const again = await reportBackfill(pool);
      expect(again.counts).toEqual({
        legacyStripeDisbursements: 0,
        legacyOutsideStripeDisbursements: 0,
        paidMethodStripe: 0,
        paidMethodOutsideStripe: 0,
        paidMethodNone: 0,
        unclassified: 3,
      });
      expect(await applyBackfill(pool)).toMatchObject({
        legacyStripeDisbursementsAdded: 0,
        legacyOutsideStripeDisbursementsAdded: 0,
        paidMethodsSet: 0,
      });
    });
  });

  it("reports how open payouts would combine and which Books bills would be voided, writing nothing", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      // The database before the backfill: sellers with several open payouts, so no index yet.
      await pool.query("drop index if exists payout_one_open_per_seller_uidx");
      const world = await seedWorld(pool);
      const oldest = await seedPayout(pool, world, {
        createdAt: "2026-11-01T10:00:00Z",
        net: "100.00",
      });
      const newer = await seedPayout(pool, world, {
        createdAt: "2026-11-08T10:00:00Z",
        net: "40.00",
      });
      // A refused transfer attempt, and one whose outcome is unknown, are attempts and stay out.
      const attempted = await seedPayout(pool, world, {
        createdAt: "2026-11-09T10:00:00Z",
        net: "7.00",
        failureReason: "stripe_transfer_failed: card_declined - refused",
      });
      await seedPayout(pool, world, {
        createdAt: "2026-11-09T11:00:00Z",
        net: "8.00",
        failureReason: "stripe_transfer_outcome_unknown: api_error - dropped",
      });
      // A note that a buyer paid outside Stripe is not an attempt: the payout combines.
      const guarded = await seedPayout(pool, world, {
        createdAt: "2026-11-10T10:00:00Z",
        net: "5.00",
        failureReason: "Buyer paid outside Stripe - pay this seller by bank transfer",
      });
      await seedAdjustment(pool, world, oldest, "100.00");
      const moved = await seedAdjustment(pool, world, newer, "40.00");
      const document = (payoutId: string, state: string) =>
        pool.query(
          `insert into accounting_document (product, legal_entity, kind, lax_reference, source_event_ref,
                                            payload, net_pence, vat_pence, gross_pence, state)
           values ('bid', 'london_auction_xchange', 'bill', $1, $2, '{}'::jsonb, 100, 0, 100, $3)`,
          [`LAX-BID-BILL-${payoutId}`, `domain_event:${randomUUID()}`, state],
        );
      await document(oldest, "pending");
      await document(newer, "pending");
      await document(attempted, "pending");

      const before = await pool.query(
        "select count(*)::int as n from payout_line where payout_id = $1",
        [newer],
      );
      const report = await reportBackfill(pool);
      expect(report.combine.sellers).toEqual([
        {
          legalEntityId: world.sellerId,
          keepPayoutId: oldest,
          keptNetMinor: 10000,
          newNetMinor: 14500,
          closing: [
            {
              payoutId: newer,
              netMinor: 4000,
              lines: [{ lineId: moved, kind: "adjustment", amountMinor: 4000 }],
            },
            { payoutId: guarded, netMinor: 500, lines: [] },
          ],
        },
      ]);
      // Every open payout's bill is voided, whether or not its payout is combined.
      expect(report.combine.booksBills.map((b) => [b.payoutId, b.state])).toEqual([
        [oldest, "pending"],
        [newer, "pending"],
        [attempted, "pending"],
      ]);
      // Nothing was combined or voided.
      const after = await pool.query(
        "select count(*)::int as n from payout_line where payout_id = $1",
        [newer],
      );
      expect(after.rows).toEqual(before.rows);
      expect(
        (await pool.query("select status from payout where id = $1", [newer])).rows[0],
      ).toEqual({ status: "scheduled" });
    });
  });

  it("rolls back to the state before, and applies again", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0426);
      const world = await seedWorld(pool);
      const payout = await seedPayout(pool, world, { status: "paid", transferId: "tr_r1" });
      // What the backfill writes for a transferred payout: one legacy money movement.
      await pool.query(
        `insert into payout_disbursement (payout_id, method, status, amount_minor, stripe_transfer_id, legacy)
         values ($1, 'stripe', 'created', 10000, 'tr_r1', true)`,
        [payout],
      );
      expect((await pool.query("select 1 from payout_disbursement")).rows).toHaveLength(1);

      await pool.query(rollback);

      expect(await ledgerEntries(pool)).toEqual([]);
      const gone = await pool.query<{ tables: string[]; held: boolean; method: boolean }>(
        `select array(select table_name::text from information_schema.tables
                       where table_schema = 'public'
                         and table_name in ('payout_disbursement', 'payout_approval',
                                            'payout_seller_preference', 'payout_statement')) as tables,
                exists (select 1 from information_schema.columns
                         where table_name = 'payout_line' and column_name = 'held_at') as held,
                exists (select 1 from information_schema.columns
                         where table_name = 'payout' and column_name = 'paid_method') as method`,
      );
      expect(gone.rows[0]).toEqual({ tables: [], held: false, method: false });
      const notNull = await pool.query<{ is_nullable: string }>(
        `select is_nullable from information_schema.columns
          where table_name = 'payout_line' and column_name = 'payout_id'`,
      );
      expect(notNull.rows[0]?.is_nullable).toBe("NO");
      expect(
        await refusedWith(pool, "update payout set status = 'sending' where id = $1", [payout]),
      ).toBe(CHECK);
      const settings = await pool.query("select key from bid_finance_setting");
      expect(settings.rows).toEqual([{ key: "commission_vat_treatment" }]);

      await runMigrationsPerTransactionThrough(pool, WHEN_0426);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0426]);
      expect(
        (await pool.query("select count(*)::int as n from bid_finance_setting")).rows[0]?.n,
      ).toBeGreaterThan(5);
    });
  });

  it("refuses to roll back while anything only the new release writes exists", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const world = await seedWorld(pool);
      const payout = await seedPayout(pool, world);
      const payment = await seedPayment(pool, world);

      await pool.query("update payout set status = 'void' where id = $1", [payout]);
      await expect(pool.query(rollback)).rejects.toThrow(/sending or void/);
      await pool.query("update payout set status = 'scheduled' where id = $1", [payout]);

      const held = (
        await pool.query<{ id: string }>(
          `insert into payout_line (payment_id, amount, kind, held_at, held_reason, held_cause, held_legal_entity_id)
           values ($1, '-5.00', 'refund', now(), 'Refund in progress', 'refund', $2) returning id`,
          [payment, world.sellerId],
        )
      ).rows[0]?.id;
      await expect(pool.query(rollback)).rejects.toThrow(/held for the next payout/);
      await pool.query("delete from payout_line where id = $1", [held]);

      await pool.query("insert into payout_seller_preference (legal_entity_id) values ($1)", [
        world.sellerId,
      ]);
      await expect(pool.query(rollback)).rejects.toThrow(/preferences/);
      await pool.query("delete from payout_seller_preference");

      // A setting staff changed, or a hold, start or account that was set, is not thrown away.
      await pool.query(
        "update bid_finance_setting set updated_by = $1 where key = 'payout_automatic_enabled'",
        [world.staffA],
      );
      await expect(pool.query(rollback)).rejects.toThrow(/settings were set by staff/);
      await pool.query("update bid_finance_setting set updated_by = null");
      await pool.query(
        "insert into bid_finance_setting (key, value) values ('payout_hold_days_stripe', '3')",
      );
      await expect(pool.query(rollback)).rejects.toThrow(/settings were set by staff/);
      await pool.query("delete from bid_finance_setting where key = 'payout_hold_days_stripe'");

      await pool.query(
        `insert into payout_disbursement (payout_id, method, status, amount_minor) values ($1, 'stripe', 'pending', 5)`,
        [payout],
      );
      await expect(pool.query(rollback)).rejects.toThrow(/money movements/);
      // None of the refusals changed anything.
      expect(await ledgerEntries(pool)).toEqual([WHEN_0426]);
    });
  });

  it("rolls back harmlessly where 0426 never ran", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0425);
      await pool.query(rollback);
      await runMigrationsPerTransaction(pool);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0426]);
    });
  });
});
