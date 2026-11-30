import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { paymentRefundReconcile } from "@auction/db/schema";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS,
  type PaymentRefundReconcileInput,
  ReconcileQueueOccupied,
} from "../interfaces/payment-refund-reconcile.repository.js";
import { DrizzlePaymentRefundReconcileRepository } from "./drizzle-payment-refund-reconcile.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const OLD_KEY = "payment_refund_reconcile_payment_id_unique";
/** Thrown to roll a test's transaction back. */
class Rollback extends Error {}

describe.skipIf(!HAS_DB)("payment refund reconcile queue (integration)", () => {
  const run = randomUUID().slice(0, 8);
  const buyer = `prr-buyer-${run}`;
  const entity = randomUUID();
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repo = new DrizzlePaymentRefundReconcileRepository(db);
  const lotIds: string[] = [];
  const paymentIds: string[] = [];

  async function payment(): Promise<string> {
    const lotId = randomUUID();
    const paymentId = randomUUID();
    lotIds.push(lotId);
    paymentIds.push(paymentId);
    await db.execute(sql`
      insert into lot (id, seller_legal_entity_id, title, auction_type, starting_price,
         current_price, start_time, end_time, status, winner_id, buyer_legal_entity_id)
      values (${lotId}, ${entity}, ${`Reconcile lot ${lotId.slice(0, 6)}`}, 'english', 100, 100,
         now() - interval '40 days', now() - interval '20 days', 'ended', ${buyer}, ${entity})`);
    await db.execute(sql`
      insert into payment (id, lot_id, buyer_id, buyer_legal_entity_id, seller_legal_entity_id,
         amount, platform_fee, status)
      values (${paymentId}, ${lotId}, ${buyer}, ${entity}, ${entity}, 100.00, 0, 'captured'::payment_status)`);
    return paymentId;
  }

  const input = (
    paymentId: string,
    stripeRefundId: string | null,
    amount = "100.00",
  ): PaymentRefundReconcileInput => ({
    paymentId,
    stripeRefundId,
    adminUserId: buyer,
    payload: { sellerLegalEntityId: entity, amount, stripeRefundId, via: "admin_manual" },
  });
  const rowsOf = (executor: Database, paymentId: string) =>
    executor
      .select()
      .from(paymentRefundReconcile)
      .where(eq(paymentRefundReconcile.paymentId, paymentId));

  /** Runs `test` against the queue as the follow-up migration leaves it (old key dropped). */
  async function withOldKeyDropped(
    test: (repo: DrizzlePaymentRefundReconcileRepository, tx: Database) => Promise<void>,
  ) {
    await db
      .transaction(async (tx) => {
        await tx.execute(
          sql.raw(`ALTER TABLE payment_refund_reconcile DROP CONSTRAINT IF EXISTS ${OLD_KEY}`),
        );
        await test(
          new DrizzlePaymentRefundReconcileRepository(tx as unknown as Database),
          tx as never,
        );
        throw new Rollback();
      })
      .catch((e) => {
        if (!(e instanceof Rollback)) throw e;
      });
  }

  beforeAll(async () => {
    const now = new Date();
    await db.execute(sql`
      insert into "user" (id, name, email, email_verified, created_at, updated_at)
      values (${buyer}, 'B', ${`${buyer}@integration.test`}, true, ${now}, ${now})`);
    await db.execute(sql`
      insert into legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
      values (${entity}, 'Reconcile entity', 'individual', 'private_collector', ${buyer}, 'approved')`);
  });

  afterAll(async () => {
    for (const id of paymentIds) {
      await db.execute(sql`delete from payment_refund_reconcile where payment_id = ${id}`);
      await db.execute(sql`delete from payment where id = ${id}`);
    }
    for (const lotId of lotIds) await db.execute(sql`delete from lot where id = ${lotId}`);
    await db.execute(sql`delete from legal_entity where id = ${entity}`);
    await db.execute(sql`delete from "user" where id = ${buyer}`);
  });

  describe("while the old one-row-per-payment key still exists (the deploy window)", () => {
    it("has both the old key and the two new indexes", async () => {
      const found = await db.execute<{ name: string }>(sql`
        select conname as name from pg_constraint where conname = ${OLD_KEY}
        union all
        select indexname from pg_indexes
        where indexname in ('payment_refund_reconcile_payment_refund_uidx',
                            'payment_refund_reconcile_payment_no_refund_uidx')`);
      expect(found.rows.map((r) => r.name).sort()).toEqual([
        OLD_KEY,
        "payment_refund_reconcile_payment_no_refund_uidx",
        "payment_refund_reconcile_payment_refund_uidx",
      ]);
    });

    it("queues a refund with an id once, however often it is queued", async () => {
      const paymentId = await payment();
      await repo.enqueue(input(paymentId, "re_a", "40.00"));
      await repo.enqueue(input(paymentId, "re_a", "60.00"));
      const rows = await rowsOf(db, paymentId);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.payload.amount).toBe("60.00");
    });

    it("queues a refund with no id once per payment", async () => {
      const paymentId = await payment();
      await repo.enqueue(input(paymentId, null, "40.00"));
      await repo.enqueue(input(paymentId, null, "60.00"));
      const rows = await rowsOf(db, paymentId);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.payload.amount).toBe("60.00");
    });

    it("flags a queued refund as stopped on its own row", async () => {
      const paymentId = await payment();
      await repo.enqueue(input(paymentId, "re_a"));
      await repo.flagStopped({ ...input(paymentId, "re_a"), error: "refund_not_recordable:x" });
      const [row] = await rowsOf(db, paymentId);
      expect(await rowsOf(db, paymentId)).toHaveLength(1);
      expect(row?.attempts).toBe(PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS);
      expect(row?.reconciledAt).toBeNull();
      expect(row?.lastError).toBe("refund_not_recordable:x");
    });

    it("leaves the reason of a stopped row alone when the refund is queued again, and clears a retrying one", async () => {
      const paymentId = await payment();
      await repo.flagStopped({ ...input(paymentId, "re_a"), error: "refund_not_recordable:x" });
      await repo.enqueue(input(paymentId, "re_a"));
      expect((await rowsOf(db, paymentId))[0]?.lastError).toBe("refund_not_recordable:x");

      const retrying = await payment();
      await repo.enqueue(input(retrying, "re_b"));
      await repo.markFailed((await rowsOf(db, retrying))[0]?.id as string, "boom", 1);
      expect((await rowsOf(db, retrying))[0]?.lastError).toBe("boom");
      await repo.enqueue(input(retrying, "re_b"));
      expect((await rowsOf(db, retrying))[0]?.lastError).toBeNull();
    });

    it("keeps one row when a refund queued without an id is flagged with one", async () => {
      const paymentId = await payment();
      await repo.enqueue(input(paymentId, null));
      await repo.flagStopped({ ...input(paymentId, "re_a"), error: "refund_not_recordable:x" });
      const rows = await rowsOf(db, paymentId);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.stripeRefundId).toBe("re_a");
      expect(rows[0]?.attempts).toBe(PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS);
    });

    it("refuses a second refund with an id loudly, and leaves the first refund's row as it was", async () => {
      const paymentId = await payment();
      await repo.enqueue(input(paymentId, "re_a", "40.00"));

      await expect(repo.enqueue(input(paymentId, "re_b", "60.00"))).rejects.toBeInstanceOf(
        ReconcileQueueOccupied,
      );
      await expect(
        repo.flagStopped({ ...input(paymentId, "re_b"), error: "refund_not_recordable:x" }),
      ).rejects.toBeInstanceOf(ReconcileQueueOccupied);

      const rows = await rowsOf(db, paymentId);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.stripeRefundId).toBe("re_a");
      expect(rows[0]?.payload.amount).toBe("40.00");
      expect(rows[0]?.attempts).toBe(0);
    });

    it("never writes a refund with no id over another refund's row", async () => {
      const paymentId = await payment();
      await repo.enqueue(input(paymentId, "re_a", "40.00"));

      await expect(repo.enqueue(input(paymentId, null, "60.00"))).rejects.toBeInstanceOf(
        ReconcileQueueOccupied,
      );

      const rows = await rowsOf(db, paymentId);
      expect(rows.map((r) => [r.stripeRefundId, r.payload.amount])).toEqual([["re_a", "40.00"]]);
    });

    it("keeps the previous release's own statement working on rows the new code wrote", async () => {
      const paymentId = await payment();
      await repo.enqueue(input(paymentId, "re_a", "40.00"));
      // What the running release does: an upsert on the payment alone.
      await db.execute(sql`
        insert into payment_refund_reconcile (payment_id, stripe_refund_id, payload)
        values (${paymentId}, 're_a', '{"amount":"75.00"}'::jsonb)
        on conflict (payment_id) do update set payload = excluded.payload`);
      const rows = await rowsOf(db, paymentId);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.payload.amount).toBe("75.00");
    });
  });

  describe("once the old key is dropped (the follow-up migration)", () => {
    it("keeps a row per refund, and a flag for one leaves the other as it was", async () => {
      await withOldKeyDropped(async (queue, tx) => {
        const paymentId = await payment();
        await queue.enqueue(input(paymentId, "re_waiting"));
        await queue.flagStopped({
          ...input(paymentId, "re_flagged"),
          error: "refund_not_recordable:x",
        });
        const rows = await rowsOf(tx, paymentId);
        expect(rows.map((r) => r.stripeRefundId).sort()).toEqual(["re_flagged", "re_waiting"]);
        const waiting = rows.find((r) => r.stripeRefundId === "re_waiting");
        expect(waiting?.attempts).toBe(0);
        expect(waiting?.lastError).toBeNull();
      });
    });

    it("keeps a refund with no id beside another refund's row, and never overwrites it", async () => {
      await withOldKeyDropped(async (queue, tx) => {
        const paymentId = await payment();
        await queue.enqueue(input(paymentId, "re_a", "40.00"));
        await queue.enqueue(input(paymentId, null, "60.00"));
        await queue.enqueue(input(paymentId, null, "70.00"));
        const rows = await rowsOf(tx, paymentId);
        expect(rows.map((r) => [r.stripeRefundId, r.payload.amount]).sort()).toEqual([
          [null, "70.00"],
          ["re_a", "40.00"],
        ]);
      });
    });

    it("does not take another refund's row when a refund with an id already has one", async () => {
      await withOldKeyDropped(async (queue, tx) => {
        const paymentId = await payment();
        await queue.enqueue(input(paymentId, null));
        await queue.enqueue(input(paymentId, "re_a"));
        // The row without an id is adopted by the first refund that names one...
        expect(await rowsOf(tx, paymentId)).toHaveLength(1);
        // ...and a different refund then gets a row of its own.
        await queue.enqueue(input(paymentId, "re_b"));
        const rows = await rowsOf(tx, paymentId);
        expect(rows.map((r) => r.stripeRefundId).sort()).toEqual(["re_a", "re_b"]);
      });
    });
  });
});
