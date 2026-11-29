import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  bidUserProfile,
  domainEvent,
  legalEntity,
  lot,
  payment,
  paymentGroup,
  paymentRefund,
  paymentRefundReconcile,
} from "@auction/db/schema";
import { PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS } from "@auction/persistence/interfaces";
import {
  DrizzlePaymentRefundReconcileRepository,
  DrizzlePaymentRefundRepository,
  DrizzlePaymentRepository,
} from "@auction/persistence/repositories";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { transactionRunnerFromDb } from "../../test/transaction-runner-from-db.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { DomainEventSink } from "../domain-event-sink.js";
import { DomainEventPublisher } from "../domain-event.publisher.js";
import { PaymentRefundReconcileService } from "./payment-refund-reconcile.service.js";
import { type RefundLedgerDeps, executePaymentRefundLedger } from "./refund-execution.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * A staff refund recorded against the real ledger, with the card refund event arriving first, a
 * refund that would go over what the payment captured, and the retry of a refund that could not be
 * recorded.
 */
describe.skipIf(!HAS_DB)("staff refunds against the payment's own record (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const runner = transactionRunnerFromDb(db);
  const payments = new DrizzlePaymentRepository(db);
  const paymentRefunds = new DrizzlePaymentRefundRepository(db);
  const reconcileRepo = new DrizzlePaymentRefundReconcileRepository(db);
  const events = new DomainEventSink(new DomainEventPublisher(), db);
  const reconcile = new PaymentRefundReconcileService(
    runner,
    payments,
    null,
    events,
    reconcileRepo,
    paymentRefunds,
  );
  const deps: RefundLedgerDeps = {
    payments,
    paymentRefunds,
    transactionRunner: runner,
    domainEventSink: events,
    payoutAdjustments: null,
    paymentRefundReconcile: reconcile,
    xeroPaymentRecorder: null,
  };

  const run = randomUUID().slice(0, 8);
  const buyerId = `sr-ledger-${run}`;
  const [sellerEntityId, buyerEntityId] = [randomUUID(), randomUUID()];
  const lotIds: string[] = [];
  const paymentIds: string[] = [];
  let groupId: string;

  beforeAll(async () => {
    const now = new Date();
    await seedIdentityUserFixtures(db, [
      { id: buyerId, name: buyerId, email: `${buyerId}@integration.test` },
    ]);
    await db.insert(bidUserProfile).values({ userId: buyerId, createdAt: now, updatedAt: now });
    await db.insert(legalEntity).values(
      [sellerEntityId, buyerEntityId].map((id) => ({
        id,
        displayName: id,
        kind: "organisation" as const,
        subkind: "gallery" as const,
        createdByUserId: buyerId,
        status: "approved" as const,
        createdAt: now,
        updatedAt: now,
      })),
    );
    const [group] = await db
      .insert(paymentGroup)
      .values({ buyerLegalEntityId: buyerEntityId, totalAmount: "300.00", checkoutRail: "card" })
      .returning({ id: paymentGroup.id });
    groupId = group?.id as string;
  });

  afterAll(async () => {
    if (paymentIds.length > 0) {
      await db.delete(domainEvent).where(inArray(domainEvent.aggregateId, paymentIds));
      await db
        .delete(paymentRefundReconcile)
        .where(inArray(paymentRefundReconcile.paymentId, paymentIds));
      await db.delete(paymentRefund).where(inArray(paymentRefund.paymentId, paymentIds));
      await db.delete(payment).where(inArray(payment.id, paymentIds));
    }
    await db.delete(paymentGroup).where(eq(paymentGroup.id, groupId));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [sellerEntityId, buyerEntityId]));
    await db.delete(bidUserProfile).where(eq(bidUserProfile.userId, buyerId));
    await deleteIdentityUserFixtures(db, [buyerId]);
  });

  async function seedPayment(over: { grouped?: boolean } = {}) {
    // One open payment per lot and buyer, so each payment is for a lot of its own.
    const lotId = randomUUID();
    const now = new Date();
    await db.insert(lot).values({
      id: lotId,
      sellerLegalEntityId: sellerEntityId,
      title: `Staff refund ${run}`,
      images: [],
      auctionType: "english" as const,
      startingPrice: "100.00",
      currentPrice: "100.00",
      minBidIncrement: "10.00",
      startTime: new Date(now.getTime() - 86_400_000),
      endTime: new Date(now.getTime() - 3_600_000),
      status: "ended" as const,
      winnerId: buyerId,
      buyerLegalEntityId: buyerEntityId,
      createdAt: now,
      updatedAt: now,
    });
    lotIds.push(lotId);
    const [row] = await db
      .insert(payment)
      .values({
        lotId,
        buyerId,
        buyerLegalEntityId: buyerEntityId,
        sellerLegalEntityId: sellerEntityId,
        amount: "100.00",
        platformFee: "0.00",
        status: "captured",
        stripeChargeId: `ch_${randomUUID().slice(0, 8)}`,
        ...(over.grouped ? { paymentGroupId: groupId } : {}),
      })
      .returning();
    if (!row) throw new Error("payment was not stored");
    paymentIds.push(row.id);
    return row;
  }

  /** What the card refund event does when it arrives first: marks it refunded and records it. */
  async function cardEventRecords(
    paymentId: string,
    pence: number,
    source: "card_webhook" | "group_webhook",
  ) {
    await runner.runInTransaction(async (tx) => {
      await paymentRefunds.lockPaymentInTransaction(tx, paymentId);
      if (pence >= 10_000) await payments.applyRefundedInTransaction(tx, paymentId, null);
      await paymentRefunds.recordInTransaction(tx, {
        paymentId,
        idempotencyKey: `evt_${randomUUID()}`,
        amountPence: pence,
        currency: "GBP",
        source,
      });
    });
  }

  const staff = (row: typeof payment.$inferSelect, pence: number, key = "re_staff") => ({
    payment: row as never,
    adminUserId: buyerId,
    stripeRefundId: key,
    via: "admin_manual" as const,
    sourceEventId: `admin_refund:${row.id}`,
    clawbackNote: "n",
    logViaField: false,
    amountPence: pence,
  });
  const recorded = (paymentId: string) =>
    db.select().from(paymentRefund).where(eq(paymentRefund.paymentId, paymentId));
  const queued = (paymentId: string) =>
    db.select().from(paymentRefundReconcile).where(eq(paymentRefundReconcile.paymentId, paymentId));
  const refundedEvents = (paymentId: string) =>
    db
      .select()
      .from(domainEvent)
      .where(
        and(eq(domainEvent.aggregateId, paymentId), eq(domainEvent.eventType, "payment.refunded")),
      );
  const statusOf = async (paymentId: string) => (await payments.findById(paymentId))?.status;

  it("records a full staff refund once: payment refunded, buyer's record and event together", async () => {
    const row = await seedPayment();

    const result = await executePaymentRefundLedger(deps, staff(row, 10_000));

    expect(result.isOk()).toBe(true);
    expect(await statusOf(row.id)).toBe("refunded");
    expect((await recorded(row.id)).map((r) => [r.source, r.amountPence])).toEqual([
      ["staff", 10_000],
    ]);
    expect(await refundedEvents(row.id)).toHaveLength(1);
    expect(await queued(row.id)).toEqual([]);
  });

  it("is a success, with nothing queued, when the card refund event recorded it first (single invoice)", async () => {
    const row = await seedPayment();
    await cardEventRecords(row.id, 10_000, "card_webhook");

    const result = await executePaymentRefundLedger(deps, staff(row, 10_000));

    expect(result.isOk()).toBe(true);
    expect((await recorded(row.id)).map((r) => r.source)).toEqual(["card_webhook"]);
    expect(await refundedEvents(row.id)).toEqual([]);
    expect(await queued(row.id)).toEqual([]);
  });

  it("is a success, with nothing queued, when the group's refund event recorded it first (Pay several)", async () => {
    const row = await seedPayment({ grouped: true });
    await cardEventRecords(row.id, 10_000, "group_webhook");

    const result = await executePaymentRefundLedger(deps, staff(row, 10_000));

    expect(result.isOk()).toBe(true);
    expect((await recorded(row.id)).map((r) => r.source)).toEqual(["group_webhook"]);
    expect(await queued(row.id)).toEqual([]);
  });

  it("flags a refund that would go over what was captured: its own error, nothing recorded, a stopped row for finance", async () => {
    const row = await seedPayment();
    await cardEventRecords(row.id, 9_000, "card_webhook");

    const result = await executePaymentRefundLedger(deps, staff(row, 2_000));

    const error = result._unsafeUnwrapErr();
    expect(error.status).toBe(409);
    expect(error.message).toMatch(/above what the payment captured/);
    expect(await statusOf(row.id)).toBe("captured");
    expect((await recorded(row.id)).map((r) => r.amountPence)).toEqual([9_000]);
    expect(await refundedEvents(row.id)).toEqual([]);
    const [flagged] = await queued(row.id);
    expect(await queued(row.id)).toHaveLength(1);
    expect(flagged?.stripeRefundId).toBe("re_staff");
    expect(flagged?.reconciledAt).toBeNull();
    expect(flagged?.attempts).toBe(PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS);
    expect(flagged?.lastError).toBe("refund_not_recordable:exceeds_payment");
    // Stopped: it stays in finance's list but is never replayed.
    expect((await reconcileRepo.listPending(200)).map((p) => p.paymentId)).not.toContain(row.id);
  });

  it("a card refund event that recorded the refund by its id is matched by a later staff refund of it", async () => {
    const row = await seedPayment();
    await runner.runInTransaction(async (tx) => {
      await paymentRefunds.lockPaymentInTransaction(tx, row.id);
      await paymentRefunds.recordInTransaction(tx, {
        paymentId: row.id,
        idempotencyKey: `evt_${randomUUID()}`,
        stripeRefundId: "re_staff",
        amountPence: 4_000,
        currency: "GBP",
        source: "card_webhook",
      });
    });

    const result = await executePaymentRefundLedger(deps, staff(row, 4_000));

    expect(result.isOk()).toBe(true);
    expect((await recorded(row.id)).map((r) => [r.source, r.amountPence])).toEqual([
      ["card_webhook", 4_000],
    ]);
    expect(await queued(row.id)).toEqual([]);
    expect(await statusOf(row.id)).toBe("captured");
  });

  it("a staff refund of the last of the payment, found already recorded by its id, leaves the invoice refunded", async () => {
    const row = await seedPayment();
    await runner.runInTransaction(async (tx) => {
      await paymentRefunds.lockPaymentInTransaction(tx, row.id);
      await paymentRefunds.recordInTransaction(tx, {
        paymentId: row.id,
        idempotencyKey: `evt_${randomUUID()}`,
        stripeRefundId: "re_staff",
        amountPence: 10_000,
        currency: "GBP",
        source: "card_webhook",
      });
    });

    const result = await executePaymentRefundLedger(deps, staff(row, 10_000));

    expect(result.isOk()).toBe(true);
    expect(await statusOf(row.id)).toBe("refunded");
    expect(await queued(row.id)).toEqual([]);
  });

  it("a retry queued before the card event arrived is done, not recorded twice", async () => {
    const row = await seedPayment();
    await reconcileRepo.enqueue({
      paymentId: row.id,
      stripeRefundId: "re_staff",
      adminUserId: buyerId,
      payload: {
        sellerLegalEntityId: sellerEntityId,
        amount: "100.00",
        stripeRefundId: "re_staff",
        via: "admin_manual",
      },
    });
    await cardEventRecords(row.id, 10_000, "card_webhook");

    const outcome = await reconcile.replayPending(50);

    expect(outcome.reconciled).toBeGreaterThanOrEqual(1);
    expect((await queued(row.id))[0]?.reconciledAt).not.toBeNull();
    expect((await recorded(row.id)).map((r) => r.source)).toEqual(["card_webhook"]);
  });

  it("a retry that would go over the cap stops, keeps the reason, and is never replayed again", async () => {
    const row = await seedPayment();
    await cardEventRecords(row.id, 9_000, "card_webhook");
    await reconcileRepo.enqueue({
      paymentId: row.id,
      stripeRefundId: "re_staff",
      adminUserId: buyerId,
      payload: {
        sellerLegalEntityId: sellerEntityId,
        amount: "100.00",
        stripeRefundId: "re_staff",
        via: "admin_manual",
      },
    });

    await reconcile.replayPending(50);
    const [first] = await queued(row.id);
    expect(first?.reconciledAt).toBeNull();
    expect(first?.attempts).toBe(PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS);
    expect(first?.lastError).toBe("refund_not_recordable:exceeds_payment");

    const pending = await reconcileRepo.listPending(200);
    expect(pending.map((p) => p.paymentId)).not.toContain(row.id);
    expect((await recorded(row.id)).map((r) => r.amountPence)).toEqual([9_000]);
  });

  const retryPayload = (refundId: string | null, amount = "100.00") => ({
    sellerLegalEntityId: sellerEntityId,
    amount,
    stripeRefundId: refundId,
    via: "admin_manual" as const,
  });
  const queue = (paymentId: string, refundId: string | null, amount = "100.00") =>
    reconcileRepo.enqueue({
      paymentId,
      stripeRefundId: refundId,
      adminUserId: buyerId,
      payload: retryPayload(refundId, amount),
    });

  it("a flag for a refund whose row was already reconciled is shown to finance again, not hidden", async () => {
    const row = await seedPayment();
    await queue(row.id, "re_staff");
    await cardEventRecords(row.id, 10_000, "card_webhook");
    await reconcile.replayPending(50);
    expect((await queued(row.id))[0]?.reconciledAt).not.toBeNull();

    await reconcile.flagNotRecordable({
      paymentId: row.id,
      stripeRefundId: "re_staff",
      adminUserId: buyerId,
      payload: retryPayload("re_staff"),
      kind: "exceeds_payment",
    });

    const [flagged] = await queued(row.id);
    expect(await queued(row.id)).toHaveLength(1);
    expect(flagged?.reconciledAt).toBeNull();
    expect(flagged?.attempts).toBe(PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS);
    expect(flagged?.lastError).toBe("refund_not_recordable:exceeds_payment");
  });

  it("a flag for one refund leaves another refund's waiting retry as it was", async () => {
    const row = await seedPayment();
    await queue(row.id, "re_waiting");

    await reconcile.flagNotRecordable({
      paymentId: row.id,
      stripeRefundId: "re_flagged",
      adminUserId: buyerId,
      payload: retryPayload("re_flagged"),
      kind: "exceeds_payment",
    });

    const rows = await queued(row.id);
    expect(rows.map((r) => r.stripeRefundId).sort()).toEqual(["re_flagged", "re_waiting"]);
    const waiting = rows.find((r) => r.stripeRefundId === "re_waiting");
    expect(waiting?.attempts).toBe(0);
    expect(waiting?.lastError).toBeNull();
    expect(waiting?.reconciledAt).toBeNull();
    const pending = await reconcileRepo.listPending(200);
    expect(pending.filter((p) => p.paymentId === row.id).map((p) => p.stripeRefundId)).toEqual([
      "re_waiting",
    ]);
  });

  it("two waiting retries of one payment are both kept and each worked through", async () => {
    const row = await seedPayment();
    await queue(row.id, "re_one", "40.00");
    await queue(row.id, "re_two", "30.00");

    await reconcile.replayPending(50);

    const rows = await queued(row.id);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.reconciledAt !== null)).toBe(true);
    // The first records its refund; the second finds the payment already refunded.
    expect((await recorded(row.id)).map((r) => r.amountPence)).toEqual([4_000]);
  });

  it("a refund without a Stripe id still has one row per payment", async () => {
    const row = await seedPayment();
    await queue(row.id, null);
    await queue(row.id, null);
    await reconcile.flagNotRecordable({
      paymentId: row.id,
      stripeRefundId: null,
      adminUserId: buyerId,
      payload: retryPayload(null),
      kind: "not_refundable",
    });

    const rows = await queued(row.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.lastError).toBe("refund_not_recordable:not_refundable");
  });
});
