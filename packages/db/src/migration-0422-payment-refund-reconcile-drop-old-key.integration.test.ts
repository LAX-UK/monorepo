import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { runMigrationsPerTransaction } from "./migrate-runner.js";
import {
  migrationTestDatabaseUrl as migrationUrl,
  withTemporaryDatabase,
} from "./testing/temporary-database.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rollback = readFileSync(join(__dirname, "../drizzle/0422_rollback.sql"), "utf8");
const BACKUP = "payment_refund_reconcile_0422_removed";

async function seedPayment(pool: pg.Pool): Promise<string> {
  const userId = `m0422-${randomUUID()}`;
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

describe.skipIf(!migrationUrl)("migration 0422 payment refund reconcile drop old key", () => {
  it("lets a payment hold a queued row per refund, and rolls back to one row keeping the flagged one", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const paymentId = await seedPayment(pool);
      const insert = (refund: string, reconciled: boolean, minute: number) =>
        pool.query(
          `insert into payment_refund_reconcile (payment_id, stripe_refund_id, payload, reconciled_at, updated_at)
           values ($1, $2, '{}'::jsonb, case when $3::boolean then now() else null end,
             timestamptz '2026-01-01' + ($4::int * interval '1 minute')) returning id`,
          [paymentId, refund, reconciled, minute],
        );
      const flagged = (await insert("re_flagged", false, 1)).rows[0]?.id as string;
      await insert("re_settled", true, 9);

      await pool.query(rollback);

      const left = await pool.query<{ id: string }>(
        "select id from payment_refund_reconcile where payment_id = $1",
        [paymentId],
      );
      expect(left.rows.map((r) => r.id)).toEqual([flagged]);
      const copied = await pool.query(`select 1 from ${BACKUP} where payment_id = $1`, [paymentId]);
      expect(copied.rowCount).toBe(1);
      await expect(insert("re_again", false, 2)).rejects.toMatchObject({ code: "23505" });
    });
  }, 120_000);
});
