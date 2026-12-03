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
  stripeRefundWatch,
} from "@auction/db/schema";
import { PAYMENT_REFUND_RECONCILE_MAX_ATTEMPTS } from "@auction/persistence/interfaces";
import {
  DrizzlePaymentRefundReconcileRepository,
  DrizzlePaymentRefundRepository,
  DrizzlePaymentRepository,
} from "@auction/persistence/repositories";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { FakeChargeRefunds } from "../../test/fake-charge-refunds.js";
import { transactionRunnerFromDb } from "../../test/transaction-runner-from-db.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { DomainEventSink } from "../domain-event-sink.js";
import { DomainEventPublisher } from "../domain-event.publisher.js";
import { StripeRefundReconcileService } from "../stripe-webhook/stripe-refund-reconcile.service.js";
import {
  completeDeferredStaffRefund,
  refundManualReviewPayment,
  refundPayment,
} from "./payment-refund-ops.js";
import { PaymentRefundReconcileService } from "./payment-refund-reconcile.service.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";
import {
  type RefundLedgerDeps,
  executePaymentRefundLedger,
  staffRefundContextOf,
} from "./refund-execution.js";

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
  /** Watched refunds that name no invoice, removed by id. */
  const unnamedWatchIds: string[] = [];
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
      await db.delete(stripeRefundWatch).where(inArray(stripeRefundWatch.paymentId, paymentIds));
      await db
        .delete(stripeRefundWatch)
        .where(inArray(stripeRefundWatch.stripeRefundId, unnamedWatchIds));
      await db.delete(payment).where(inArray(payment.id, paymentIds));
    }
    await db.delete(paymentGroup).where(eq(paymentGroup.id, groupId));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [sellerEntityId, buyerEntityId]));
    await db.delete(bidUserProfile).where(eq(bidUserProfile.userId, buyerId));
    await deleteIdentityUserFixtures(db, [buyerId]);
  });

  async function seedPayment(
    over: {
      grouped?: boolean;
      /** Money in review that arrived by bank transfer and has no charge. */
      heldByTransferPence?: number;
    } = {},
  ) {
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
        ...(over.heldByTransferPence === undefined
          ? { status: "captured" as const, stripeChargeId: `ch_${randomUUID().slice(0, 8)}` }
          : {
              status: "requires_manual_review" as const,
              stripePaymentIntentId: `pi_${randomUUID().slice(0, 8)}`,
              transferReceivedPence: over.heldByTransferPence,
            }),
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
    // Both are recorded: together they are less than the payment, which stays captured so the
    // rest can still be refunded.
    expect((await recorded(row.id)).map((r) => r.amountPence).sort()).toEqual([3_000, 4_000]);
    expect(await statusOf(row.id)).toBe("captured");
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

  describe("part refunds", () => {
    const stripeIds = (paymentId: string) =>
      recorded(paymentId).then((rows) => rows.map((r) => r.stripeRefundId).sort());

    it("two part refunds are both recorded, and the payment is refunded only when they reach what it captured", async () => {
      const row = await seedPayment();

      expect((await executePaymentRefundLedger(deps, staff(row, 4_000, "re_a"))).isOk()).toBe(true);
      expect(await statusOf(row.id)).toBe("captured");
      expect((await executePaymentRefundLedger(deps, staff(row, 3_000, "re_b"))).isOk()).toBe(true);
      expect(await statusOf(row.id)).toBe("captured");
      expect((await recorded(row.id)).map((r) => r.amountPence).sort()).toEqual([3_000, 4_000]);
      expect(await refundedEvents(row.id)).toHaveLength(2);

      expect((await executePaymentRefundLedger(deps, staff(row, 3_000, "re_c"))).isOk()).toBe(true);
      expect(await statusOf(row.id)).toBe("refunded");
      expect(await stripeIds(row.id)).toEqual(["re_a", "re_b", "re_c"]);
      expect(await queued(row.id)).toEqual([]);
    });

    it("a second refund is told apart by its Stripe refund id: a repeat of the first changes nothing", async () => {
      const row = await seedPayment();
      await executePaymentRefundLedger(deps, staff(row, 4_000, "re_a"));
      await executePaymentRefundLedger(deps, staff(row, 3_000, "re_b"));

      const again = await executePaymentRefundLedger(deps, staff(row, 4_000, "re_a"));

      expect(again.isOk()).toBe(true);
      expect((await recorded(row.id)).map((r) => r.amountPence).sort()).toEqual([3_000, 4_000]);
      expect(await refundedEvents(row.id)).toHaveLength(2);
      expect(await queued(row.id)).toEqual([]);
    });

    it("a part refund that would go over what is left is flagged, and the payment stays as it was", async () => {
      const row = await seedPayment();
      await executePaymentRefundLedger(deps, staff(row, 7_000, "re_a"));

      const result = await executePaymentRefundLedger(deps, staff(row, 4_000, "re_b"));

      expect(result._unsafeUnwrapErr().status).toBe(409);
      expect(await statusOf(row.id)).toBe("captured");
      expect((await recorded(row.id)).map((r) => r.amountPence)).toEqual([7_000]);
      expect((await queued(row.id)).map((r) => r.stripeRefundId)).toEqual(["re_b"]);
    });

    it("money held from a part bank transfer is refunded for what arrived, and the payment is refunded when that is returned", async () => {
      const row = await seedPayment({ heldByTransferPence: 4_000 });
      const held = { ...row, transferReceivedPence: 4_000 };

      const tooMuch = await executePaymentRefundLedger(deps, staff(held, 5_000, "re_big"));
      expect(tooMuch._unsafeUnwrapErr().status).toBe(409);
      expect(await recorded(row.id)).toEqual([]);

      await executePaymentRefundLedger(deps, staff(held, 1_500, "re_a"));
      expect(await statusOf(row.id)).toBe("requires_manual_review");
      // What is left is what arrived less what was already refunded, not the whole invoice.
      const over = await executePaymentRefundLedger(deps, staff(held, 3_000, "re_b"));
      expect(over._unsafeUnwrapErr().status).toBe(409);
      await executePaymentRefundLedger(deps, staff(held, 2_500, "re_c"));
      expect(await statusOf(row.id)).toBe("refunded");
      expect((await recorded(row.id)).map((r) => r.amountPence).sort()).toEqual([1_500, 2_500]);
    });
  });

  describe("a staff full refund returns only what is left", () => {
    /**
     * Stripe as the gateway sees it: one refund per idempotency key (charge, invoice, amount), so
     * a request repeated with the same amount gets the same refund back.
     */
    function stripeFake() {
      const made = new Map<string, { refundId: string; amountPence: number }>();
      const createRefund = vi.fn(
        async (input: { chargeId?: string; paymentId?: string; amount?: number }) => {
          const key = `${input.chargeId}:${input.paymentId ?? ""}:${input.amount}`;
          let refund = made.get(key);
          if (!refund) {
            refund = { refundId: `re_${randomUUID().slice(0, 8)}`, amountPence: input.amount ?? 0 };
            made.set(key, refund);
          }
          return { kind: "created" as const, status: "succeeded", ...refund };
        },
      );
      return { createRefund, made };
    }
    function serviceWith(createRefund: ReturnType<typeof stripeFake>["createRefund"]) {
      return {
        payments,
        paymentRefunds,
        transactionRunner: runner,
        domainEventSink: events,
        payoutAdjustments: null,
        paymentRefundReconcile: reconcile,
        xeroPaymentRecorder: null,
        stripePayments: { isConfigured: () => true, createRefund },
        refundWatch: null,
      } as unknown as PaymentServiceDeps;
    }
    const fullRefund = (serviceDeps: PaymentServiceDeps, paymentId: string) =>
      refundPayment(serviceDeps, buyerId, "staff", paymentId, ["administrator"] as never);
    async function watchUnfinished(
      row: typeof payment.$inferSelect,
      pence: number,
      over: { names?: string | null; status?: string; settled?: boolean } = {},
    ) {
      const stripeRefundId = `re_w_${randomUUID().slice(0, 8)}`;
      const names = over.names === undefined ? row.id : over.names;
      if (names === null) unnamedWatchIds.push(stripeRefundId);
      await db.insert(stripeRefundWatch).values({
        stripeRefundId,
        stripeChargeId: row.stripeChargeId as string,
        status: over.status ?? "pending",
        amountPence: pence,
        paymentId: names,
        ...(over.settled ? { settledAt: new Date() } : {}),
      });
      return stripeRefundId;
    }

    it("after a part refund, refunds the rest and the payment ends refunded", async () => {
      const row = await seedPayment();
      await executePaymentRefundLedger(deps, staff(row, 4_000, "re_part"));
      const stripe = stripeFake();

      const result = await fullRefund(serviceWith(stripe.createRefund), row.id);

      expect(result.isOk()).toBe(true);
      expect(stripe.createRefund).toHaveBeenCalledWith(expect.objectContaining({ amount: 6_000 }));
      expect((await recorded(row.id)).map((r) => r.amountPence).sort()).toEqual([4_000, 6_000]);
      expect(await statusOf(row.id)).toBe("refunded");
    });

    it("refuses when earlier refunds already reach what was captured, and asks Stripe nothing", async () => {
      const row = await seedPayment();
      // Two card refunds of half each: the record holds it all, though the invoice still reads
      // captured.
      await cardEventRecords(row.id, 5_000, "card_webhook");
      await cardEventRecords(row.id, 5_000, "card_webhook");
      const stripe = stripeFake();

      const result = await fullRefund(serviceWith(stripe.createRefund), row.id);

      expect(result._unsafeUnwrapErr()).toMatchObject({ status: 409 });
      expect(stripe.createRefund).not.toHaveBeenCalled();
      expect((await recorded(row.id)).map((r) => r.amountPence)).toEqual([5_000, 5_000]);
    });

    it("two full refunds submitted together return the money once", async () => {
      const row = await seedPayment();
      const stripe = stripeFake();
      const service = serviceWith(stripe.createRefund);

      const results = await Promise.all([fullRefund(service, row.id), fullRefund(service, row.id)]);

      // Whichever measured first refunds the whole; the other either gets the same Stripe refund
      // back (it measured before the first was recorded) or is told nothing is left.
      const outcomes = results.map((r) => (r.isOk() ? "ok" : r.error.message));
      expect(outcomes).toContain("ok");
      for (const outcome of outcomes) {
        expect(["ok", "Cannot refund: this payment is already fully refunded"]).toContain(outcome);
      }
      expect(stripe.made.size).toBe(1);
      expect((await recorded(row.id)).map((r) => r.amountPence)).toEqual([10_000]);
      expect(await refundedEvents(row.id)).toHaveLength(1);
      expect(await statusOf(row.id)).toBe("refunded");
      expect(await queued(row.id)).toEqual([]);
    });

    it("takes off a refund Stripe has not finished, and the payment is refunded once it is recorded", async () => {
      const row = await seedPayment();
      const pendingId = await watchUnfinished(row, 3_000);
      const stripe = stripeFake();

      const result = await fullRefund(serviceWith(stripe.createRefund), row.id);

      expect(result.isOk()).toBe(true);
      expect(stripe.createRefund).toHaveBeenCalledWith(expect.objectContaining({ amount: 7_000 }));
      expect(await statusOf(row.id)).toBe("captured");

      // Stripe finishes the earlier refund and it is recorded: everything is now returned.
      const done = await executePaymentRefundLedger(deps, staff(row, 3_000, pendingId));
      expect(done.isOk()).toBe(true);
      expect(await statusOf(row.id)).toBe("refunded");
    });

    it("refuses, asking Stripe nothing, while an unfinished refund covers what is left", async () => {
      const row = await seedPayment();
      await executePaymentRefundLedger(deps, staff(row, 4_000, "re_part"));
      await watchUnfinished(row, 6_000, { status: "requires_action" });
      const stripe = stripeFake();

      const result = await fullRefund(serviceWith(stripe.createRefund), row.id);

      expect(result._unsafeUnwrapErr()).toMatchObject({ status: 409 });
      expect(result._unsafeUnwrapErr().message).toContain("still being completed by Stripe");
      expect(stripe.createRefund).not.toHaveBeenCalled();
      expect((await recorded(row.id)).map((r) => r.amountPence)).toEqual([4_000]);
    });

    it("counts only unfinished refunds that are the payment's and not already recorded", async () => {
      const row = await seedPayment();
      // Finished and settled, failed, or already on the record: none of these hold money back.
      await watchUnfinished(row, 1_000, { status: "succeeded", settled: true });
      await watchUnfinished(row, 1_000, { status: "failed" });
      const recordedId = await watchUnfinished(row, 1_000);
      await executePaymentRefundLedger(deps, staff(row, 1_000, recordedId));
      // A refund against the payment's own charge that names no invoice is the payment's.
      await watchUnfinished(row, 2_000, { names: null });
      const stripe = stripeFake();

      const result = await fullRefund(serviceWith(stripe.createRefund), row.id);

      expect(result.isOk()).toBe(true);
      expect(stripe.createRefund).toHaveBeenCalledWith(expect.objectContaining({ amount: 7_000 }));
    });

    it("on a charge shared by several invoices, counts only the refunds that name this one", async () => {
      const row = await seedPayment({ grouped: true });
      const sibling = await seedPayment({ grouped: true });
      const sharedCharge = { ...sibling, stripeChargeId: row.stripeChargeId };
      await watchUnfinished(sharedCharge, 5_000);
      await watchUnfinished(row, 2_000, { names: null });
      await watchUnfinished(row, 1_500);
      const stripe = stripeFake();

      const result = await fullRefund(serviceWith(stripe.createRefund), row.id);

      expect(result.isOk()).toBe(true);
      expect(stripe.createRefund).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 8_500, paymentId: row.id }),
      );
    });
  });

  describe("a staff refund Stripe has not finished (part bank transfer in review)", () => {
    const TRANSFERRED = 4_000;

    function serviceFor(createdStatus: string) {
      const watched: { staffRefund: unknown; amountPence: number; stripeRefundId: string }[] = [];
      const addClawback = vi.fn().mockResolvedValue(undefined);
      const createRefund = vi.fn(async (input: { amount?: number }) => ({
        kind: "created" as const,
        refundId: "re_pending",
        status: createdStatus,
        amountPence: input.amount ?? 0,
        // A refund made by PaymentIntent names the charge it went against.
        chargeId: "ch_pi",
      }));
      const serviceDeps = {
        payments,
        paymentRefunds,
        transactionRunner: runner,
        domainEventSink: events,
        payoutAdjustments: { addPaymentLineToOpenPayoutOrCreateClawback: addClawback },
        paymentRefundReconcile: reconcile,
        xeroPaymentRecorder: null,
        stripePayments: { isConfigured: () => true, createRefund },
        refundWatch: {
          watch: async (rows: typeof watched) => {
            watched.push(...rows);
          },
        },
      } as unknown as PaymentServiceDeps;
      return { serviceDeps, watched, addClawback, createRefund };
    }

    it("records only what Stripe reports it refunded, not the whole invoice, when the refund then succeeds", async () => {
      const row = await seedPayment({ heldByTransferPence: TRANSFERRED });
      const t = serviceFor("pending");

      const asked = await refundManualReviewPayment(t.serviceDeps, buyerId, "staff", row.id, [
        "administrator",
      ] as never);
      expect(asked.isErr() ? asked.error.message : "ok").toBe("ok");
      // Only what the transfer delivered is sent back to Stripe, and nothing is recorded yet.
      expect(t.createRefund).toHaveBeenCalledWith(expect.objectContaining({ amount: TRANSFERRED }));
      expect(await recorded(row.id)).toEqual([]);
      expect(t.watched).toHaveLength(1);

      // The refund reconcile job sees Stripe has now finished it.
      const stripe = new FakeChargeRefunds();
      stripe.add({
        id: "re_pending",
        chargeId: "ch_pi",
        amountPence: TRANSFERRED,
        status: "succeeded",
      });
      stripe.charges.set("ch_pi", { id: "ch_pi" } as never);
      const [watchedRow] = t.watched;
      const job = new StripeRefundReconcileService({
        watch: {
          claimDue: async () => [
            {
              stripeRefundId: "re_pending",
              stripeChargeId: "ch_pi",
              status: "pending",
              amountPence: TRANSFERRED,
              paymentId: row.id,
              staffRefund: watchedRow?.staffRefund ?? null,
              attempts: 0,
            } as never,
          ],
          reschedule: async () => undefined,
          markSettled: async () => undefined,
        },
        refunds: stripe,
        settleCharge: async () => ({ processed: true }),
        completeStaffRefund: (context, refund) =>
          completeDeferredStaffRefund(t.serviceDeps, context, refund),
      });
      expect(staffRefundContextOf(watchedRow?.staffRefund)).not.toBeNull();

      const summary = await job.run();

      expect(summary.settled).toBe(1);
      expect((await recorded(row.id)).map((r) => [r.stripeRefundId, r.amountPence])).toEqual([
        ["re_pending", TRANSFERRED],
      ]);
      expect(t.addClawback).toHaveBeenCalledTimes(1);
      expect(t.addClawback).toHaveBeenCalledWith(expect.objectContaining({ amount: "-40.00" }));
      expect(await statusOf(row.id)).toBe("refunded");
      expect(await queued(row.id)).toEqual([]);
    });
  });
});
