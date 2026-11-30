import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  bidIdentityDirectory,
  bidUserProfile,
  domainEvent,
  legalEntity,
  lot,
  payment,
  processedStripeEvents,
} from "@auction/db/schema";
import { createPaymentEligibilityGate } from "@auction/finance-runtime";
import {
  DrizzleAmlHoldStore,
  DrizzleLegalEntityMembershipReader,
  DrizzleLegalEntityReader,
  DrizzleLegalEntityRepository,
  DrizzlePaymentRefundRepository,
  DrizzlePaymentRepository,
  DrizzleUnappliedMoneyReader,
} from "@auction/persistence/repositories";
import { eq, inArray, like } from "drizzle-orm";
import type Stripe from "stripe";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { transactionRunnerFromDb } from "../../test/transaction-runner-from-db.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { DomainEventSink } from "../domain-event-sink.js";
import { DomainEventPublisher } from "../domain-event.publisher.js";
import { PaymentCaptureService } from "../payment/payment-capture.service.js";
import { UnappliedMoneyRecorder } from "../payment/unapplied-money.recorder.js";
import { PaymentIntentSucceededHandler } from "./payment-intent-succeeded.handler.js";
import type { StripePaymentWebhookDeps } from "./payment-webhook-lookup.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/** Lets `parties` callers through only once all of them have arrived. */
function barrier(parties: number) {
  let arrived = 0;
  let release: () => void = () => {};
  const open = new Promise<void>((resolve) => {
    release = resolve;
  });
  return async () => {
    arrived += 1;
    if (arrived >= parties) release();
    await open;
  };
}

/**
 * Two "payment succeeded" events for one invoice, and money arriving for an invoice already in
 * manual review, against a real database: no payment may be taken without a trace.
 */
describe.skipIf(!HAS_DB)("payment_intent.succeeded races and held invoices (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const runner = transactionRunnerFromDb(db);
  const payments = new DrizzlePaymentRepository(db);
  const refundRecords = new DrizzlePaymentRefundRepository(db);
  const events = new DomainEventSink(new DomainEventPublisher(), db);
  const reader = new DrizzleUnappliedMoneyReader(db);
  const recorder = new UnappliedMoneyRecorder(reader, events);
  const capture = new PaymentCaptureService(
    runner,
    payments,
    { findById: async () => null } as never,
    { findById: async () => null } as never,
    events,
    null,
    {} as never,
    null,
    null,
    null,
    null,
    null,
    recorder,
  );

  const gate = createPaymentEligibilityGate({
    accounts: new DrizzleLegalEntityRepository(
      new DrizzleLegalEntityReader(db),
      new DrizzleLegalEntityMembershipReader(db),
    ),
    identity: null,
    env: { NODE_ENV: "test", APP_ENV: "test" },
    amlHolds: new DrizzleAmlHoldStore(db),
  });
  const handlerWithGate = () =>
    new PaymentIntentSucceededHandler({
      transactionRunner: runner,
      payments,
      paymentRefunds: refundRecords,
      paymentCapture: capture,
      domainEventSink: events,
      unappliedMoney: recorder,
      paymentEligibility: gate,
    } as unknown as StripePaymentWebhookDeps);

  const handlerWith = (paymentsRepo: DrizzlePaymentRepository) =>
    new PaymentIntentSucceededHandler({
      transactionRunner: runner,
      payments: paymentsRepo,
      paymentRefunds: refundRecords,
      paymentCapture: capture,
      domainEventSink: events,
      unappliedMoney: recorder,
      paymentEligibility: null,
    } as unknown as StripePaymentWebhookDeps);

  const run = randomUUID().slice(0, 8);
  const buyerId = `race-buyer-${run}`;
  const buyerEntityId = randomUUID();
  const sellerId = randomUUID();
  const lotId = randomUUID();
  let paymentId: string;

  const eventOf = () => ({ id: `evt_race_${run}_${randomUUID()}` }) as unknown as Stripe.Event;
  const money = () => ({
    pi: `pi_race_${run}_${randomUUID()}`,
    ch: `ch_race_${run}_${randomUUID()}`,
  });
  const succeeded = (pi: string, ch: string) =>
    ({
      id: pi,
      amount: 10_000,
      amount_received: 10_000,
      currency: "gbp",
      metadata: { paymentId },
      latest_charge: ch,
    }) as unknown as Stripe.PaymentIntent;
  const openTasks = (pi: string) => reader.listOpen({ paymentIntentId: pi, limit: 5 });

  beforeAll(async () => {
    const now = new Date();
    await seedIdentityUserFixtures(db, [
      { id: buyerId, name: "Buyer", email: `${buyerId}@integration.test` },
    ]);
    await db.insert(bidIdentityDirectory).values({
      subjectId: buyerId,
      email: `${buyerId}@integration.test`,
      name: "Buyer",
      identityCreatedAt: now,
    });
    await db.insert(legalEntity).values([
      {
        id: buyerEntityId,
        displayName: "Buyer",
        kind: "individual",
        subkind: "private_collector",
        createdByUserId: buyerId,
        status: "approved",
      },
      {
        id: sellerId,
        displayName: "Seller",
        kind: "individual",
        subkind: "private_collector",
        createdByUserId: buyerId,
        status: "approved",
      },
    ]);
    await db.insert(lot).values({
      id: lotId,
      title: "Work",
      images: [],
      auctionType: "english",
      startingPrice: "10.00",
      currentPrice: "100.00",
      minBidIncrement: "10.00",
      startTime: new Date(now.getTime() - 3 * 86_400_000),
      endTime: new Date(now.getTime() - 86_400_000),
      status: "ended",
      sellerLegalEntityId: sellerId,
      winnerId: buyerId,
      buyerLegalEntityId: buyerEntityId,
    });
  });

  const clear = async () => {
    const old = (
      await db.select({ id: payment.id }).from(payment).where(eq(payment.lotId, lotId))
    ).map((r) => r.id);
    if (old.length) {
      await db.delete(domainEvent).where(inArray(domainEvent.aggregateId, old));
    }
    await db.delete(payment).where(eq(payment.lotId, lotId));
  };

  const reset = async (status: "pending" | "requires_manual_review") => {
    await clear();
    const [row] = await db
      .insert(payment)
      .values({
        lotId,
        buyerId,
        buyerLegalEntityId: buyerEntityId,
        sellerLegalEntityId: sellerId,
        amount: "100.00",
        platformFee: "5.00",
        status,
      })
      .returning({ id: payment.id });
    paymentId = row?.id as string;
  };

  beforeEach(() => reset("pending"));

  afterAll(async () => {
    await clear();
    await db.delete(lot).where(eq(lot.id, lotId));
    await db
      .delete(processedStripeEvents)
      .where(like(processedStripeEvents.eventId, `evt_race_${run}_%`));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [buyerEntityId, sellerId]));
    await db.delete(bidUserProfile).where(eq(bidUserProfile.userId, buyerId));
    await db.delete(bidIdentityDirectory).where(eq(bidIdentityDirectory.subjectId, buyerId));
    await deleteIdentityUserFixtures(db, [buyerId]);
  });

  it("a second succeeded event racing the first leaves its money as an open finance task", async () => {
    // Both events read the invoice as unpaid before either has committed.
    const bothRead = barrier(2);
    let reads = 0;
    const racing = Object.create(payments) as DrizzlePaymentRepository;
    racing.findById = async (id: string) => {
      const row = await payments.findById(id);
      reads += 1;
      if (reads <= 2) await bothRead();
      return row;
    };
    const a = money();
    const b = money();

    const results = await Promise.all([
      handlerWith(racing).handle(eventOf(), succeeded(a.pi, a.ch)),
      handlerWith(racing).handle(eventOf(), succeeded(b.pi, b.ch)),
    ]);

    const row = await payments.findById(paymentId);
    expect(row?.status).toBe("captured");
    const winner = row?.stripePaymentIntentId === a.pi ? a : b;
    const loser = winner === a ? b : a;
    expect(results.map((r) => r.action).sort()).toEqual([
      "payment_intent_succeeded",
      "unapplied_money_recorded",
    ]);
    expect(await openTasks(winner.pi)).toEqual([]);
    const tasks = await openTasks(loser.pi);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.reason).toBe("invoice_already_paid");
  });

  it("an AML hold set after the checkout opened keeps the money out of capture", async () => {
    const holds = new DrizzleAmlHoldStore(db);
    await holds.setHold(buyerId, "hold", "screening_review");
    try {
      const { pi, ch } = money();
      await payments.updateStripePaymentIntentId(paymentId, pi);

      const result = await handlerWithGate().handle(eventOf(), succeeded(pi, ch));

      expect(result.action).toBe("payment_intent_succeeded_held");
      const row = await payments.findById(paymentId);
      expect(row?.status).toBe("requires_manual_review");
      expect(row?.stripeChargeId).toBe(ch);
    } finally {
      await holds.clearHold(buyerId);
    }
  });

  it("the same money is captured once the account has no hold", async () => {
    const { pi, ch } = money();
    const result = await handlerWithGate().handle(eventOf(), succeeded(pi, ch));
    expect(result.action).toBe("payment_intent_succeeded");
    expect((await payments.findById(paymentId))?.status).toBe("captured");
  });

  it("a replay of the money already recorded creates no task", async () => {
    const { pi, ch } = money();
    await handlerWith(payments).handle(eventOf(), succeeded(pi, ch));
    await handlerWith(payments).handle(eventOf(), succeeded(pi, ch));
    expect((await payments.findById(paymentId))?.status).toBe("captured");
    expect(await openTasks(pi)).toEqual([]);
  });

  it("money for an invoice in manual review is kept with it, never captured", async () => {
    await reset("requires_manual_review");
    const { pi, ch } = money();

    const result = await handlerWith(payments).handle(eventOf(), succeeded(pi, ch));

    expect(result.action).toBe("payment_intent_succeeded_held");
    const row = await payments.findById(paymentId);
    expect(row?.status).toBe("requires_manual_review");
    expect(row?.stripePaymentIntentId).toBe(pi);
    expect(row?.stripeChargeId).toBe(ch);
  });

  it("a second payment for an invoice in review that already holds money is a finance task", async () => {
    await reset("requires_manual_review");
    const first = money();
    const second = money();
    await handlerWith(payments).handle(eventOf(), succeeded(first.pi, first.ch));

    const result = await handlerWith(payments).handle(eventOf(), succeeded(second.pi, second.ch));

    expect(result.action).toBe("unapplied_money_recorded");
    const row = await payments.findById(paymentId);
    expect(row?.status).toBe("requires_manual_review");
    expect(row?.stripePaymentIntentId).toBe(first.pi);
    expect(await openTasks(second.pi)).toHaveLength(1);
  });

  it("money for the intent a checkout wrote on a review invoice at creation is held, never captured", async () => {
    await reset("requires_manual_review");
    const { pi, ch } = money();
    await payments.updateStripePaymentIntentId(paymentId, pi);

    const result = await handlerWith(payments).handle(eventOf(), succeeded(pi, ch));

    expect(result.action).toBe("payment_intent_succeeded_held");
    const row = await payments.findById(paymentId);
    expect(row?.status).toBe("requires_manual_review");
    expect(row?.stripeChargeId).toBe(ch);
  });

  it("two events racing on a review invoice with no money: one is held, the other a finance task, neither fails", async () => {
    // Without the row lock, the second event re-evaluates after the first commits, matches no
    // row and fails the webhook with held_money_not_applied.
    await reset("requires_manual_review");
    const bothRead = barrier(2);
    let reads = 0;
    const racing = Object.create(payments) as DrizzlePaymentRepository;
    racing.findById = async (id: string) => {
      const row = await payments.findById(id);
      reads += 1;
      if (reads <= 2) await bothRead();
      return row;
    };
    const a = money();
    const b = money();

    const results = await Promise.all([
      handlerWith(racing).handle(eventOf(), succeeded(a.pi, a.ch)),
      handlerWith(racing).handle(eventOf(), succeeded(b.pi, b.ch)),
    ]);

    expect(results.map((r) => r.action).sort()).toEqual([
      "payment_intent_succeeded_held",
      "unapplied_money_recorded",
    ]);
    const row = await payments.findById(paymentId);
    expect(row?.status).toBe("requires_manual_review");
    const winner = row?.stripePaymentIntentId === a.pi ? a : b;
    const loser = winner === a ? b : a;
    expect(await openTasks(winner.pi)).toEqual([]);
    expect(await openTasks(loser.pi)).toHaveLength(1);
  });
});
