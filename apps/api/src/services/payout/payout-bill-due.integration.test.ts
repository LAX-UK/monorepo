import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { domainEvent, legalEntity, lot, payment, payout, payoutLine } from "@auction/db/schema";
import { ConnectTransferInitiationService } from "@auction/finance-runtime";
import {
  DrizzlePayoutRepository,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import { and, eq, inArray } from "drizzle-orm";
import StripeSdk from "stripe";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { DomainEventSink } from "../domain-event-sink.js";
import { DomainEventPublisher } from "../domain-event.publisher.js";
import { PayoutService } from "../payout.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

type FakeTransfer = {
  id: string;
  transfer_group: string;
  destination: string;
  amount: number;
  currency: string;
  metadata: Record<string, string>;
  reversed?: boolean;
  amount_reversed?: number;
};

/**
 * Every way a payout leaves `scheduled` tells the books once, in the same transaction as the move:
 * the transfer step (Send now, the bulk run, a staff retry) writes `payout.bill_due`; a payout paid
 * by hand or by a Stripe transfer event is billed by its `payout.paid` event, which carries the
 * bill. Moves that are not the first leaving of `scheduled` (adopting or releasing a blocked
 * payout) tell nothing more. Stripe is an in-memory fake.
 */
describe.skipIf(!HAS_DB)("a payout leaving scheduled tells the books once (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repo = new DrizzlePayoutRepository(db);
  const runner = new DrizzleTransactionRunner(db);
  const events = new DomainEventSink(
    new DomainEventPublisher({ publishValidateMode: "enforce" }),
    db,
  );
  const run = randomUUID().slice(0, 8);
  const userId = `bill-due-${run}`;
  const buyerId = randomUUID();
  const sellerId = randomUUID();
  const lotIds: string[] = [];
  const extraSellers: string[] = [];
  const payoutIds: string[] = [];
  const store: FakeTransfer[] = [];
  let createFails = false;
  let connectReady = true;

  const stripe = {
    charges: { retrieve: async () => ({ currency: "gbp" }) },
    transfers: {
      list: async (params: { transfer_group?: string }) => ({
        data: store.filter((t) => t.transfer_group === params.transfer_group),
        has_more: false,
      }),
      create: async (params: Omit<FakeTransfer, "id">) => {
        if (createFails) {
          throw new StripeSdk.errors.StripeInvalidRequestError({
            message: "Insufficient funds",
            code: "balance_insufficient",
          });
        }
        // A slow Stripe: a second press has time to reach the row lock while the first is inside.
        await new Promise((resolve) => setTimeout(resolve, 30));
        const transfer = { ...params, id: `tr_bill_due_${randomUUID().slice(0, 8)}` };
        store.push(transfer);
        return transfer;
      },
    },
  };

  const transfers = new ConnectTransferInitiationService(
    { warn: () => {}, error: () => {}, info: () => {} } as never,
    {
      findLegalEntityById: async () => ({ stripeConnectAccountId: "acct_bill_due" }),
      findStripeChargeIdByPaymentId: async () => `ch_bill_due_${run}`,
    } as never,
    { get: () => stripe } as never,
    { syncAccountFromStripe: async () => ({ ready: connectReady }) } as never,
    repo,
    events,
    undefined,
    { runner, events },
  );

  const service = new PayoutService(
    repo,
    runner,
    events,
    undefined,
    (tx) => new DrizzlePayoutRepository(tx),
    () => ({ listProcessorUserIds: async () => [] }),
  );

  /** A sold lot and its captured payment: a sale line belongs to exactly one payout. */
  async function newSale(seller = sellerId): Promise<string> {
    const now = new Date();
    const lotId = randomUUID();
    lotIds.push(lotId);
    await db.insert(lot).values({
      id: lotId,
      title: "Bill due",
      images: [],
      auctionType: "english",
      startingPrice: "10.00",
      currentPrice: "100.00",
      minBidIncrement: "10.00",
      startTime: new Date(now.getTime() - 3 * 86_400_000),
      endTime: new Date(now.getTime() - 86_400_000),
      status: "ended",
      sellerLegalEntityId: seller,
      winnerId: userId,
      buyerLegalEntityId: buyerId,
    });
    const [paid] = await db
      .insert(payment)
      .values({
        lotId,
        buyerId: userId,
        buyerLegalEntityId: buyerId,
        sellerLegalEntityId: seller,
        amount: "100.00",
        platformFee: "5.00",
        status: "captured",
        stripeChargeId: `ch_bill_due_${randomUUID().slice(0, 8)}`,
      })
      .returning({ id: payment.id });
    return paid?.id as string;
  }

  /** A seller of its own: a seller has one open payout, so a test with two open ones needs two. */
  async function otherSeller(): Promise<ReturnType<typeof randomUUID>> {
    const id = randomUUID();
    extraSellers.push(id);
    await db.insert(legalEntity).values({
      id,
      displayName: "Bill Due other",
      kind: "individual",
      subkind: "private_collector",
      createdByUserId: userId,
      status: "approved",
    });
    return id;
  }

  async function newPayout(
    net = "95.00",
    status: "scheduled" | "failed" = "scheduled",
    seller: ReturnType<typeof randomUUID> = sellerId,
  ) {
    const gross = Number(net) < 0 ? "0.00" : (Number(net) + 5).toFixed(2);
    const platformFee = Number(net) < 0 ? (-Number(net)).toFixed(2) : "5.00";
    const made = await repo.create({
      legalEntityId: seller,
      periodStart: new Date(0),
      periodEnd: new Date(),
      grossAmount: gross,
      platformFee,
      stripeFee: "0.00",
      netAmount: net,
      currency: "GBP",
    });
    payoutIds.push(made.id);
    await db.insert(payoutLine).values(
      Number(net) > 0
        ? {
            payoutId: made.id,
            paymentId: await newSale(seller),
            amount: net,
            kind: "sale" as const,
          }
        : {
            payoutId: made.id,
            amount: net,
            kind: "adjustment" as const,
            createdByUserId: userId,
            note: "Fixture adjustment",
          },
    );
    if (status === "failed") {
      await db
        .update(payout)
        .set({ status: "failed", processedAt: new Date(Date.now() - 3_600_000) })
        .where(eq(payout.id, made.id));
    }
    return made.id;
  }

  const billDueEvents = async (payoutId: string) =>
    db
      .select({ payload: domainEvent.payload })
      .from(domainEvent)
      .where(
        and(eq(domainEvent.aggregateId, payoutId), eq(domainEvent.eventType, "payout.bill_due")),
      );
  const statusOf = async (payoutId: string) =>
    (await db.select({ status: payout.status }).from(payout).where(eq(payout.id, payoutId)))[0]
      ?.status;

  beforeAll(async () => {
    await seedIdentityUserFixtures(db, [
      { id: userId, name: "Bill Due", email: `${userId}@integration.test` },
    ]);
    await db.insert(legalEntity).values(
      [buyerId, sellerId].map((id, i) => ({
        id,
        displayName: `Bill Due ${i}`,
        kind: "individual" as const,
        subkind: "private_collector" as const,
        createdByUserId: userId,
        status: "approved" as const,
      })),
    );
  });

  // A seller has one open payout: what a test leaves open is closed before the next one starts.
  afterEach(async () => {
    await db
      .update(payout)
      .set({ status: "void" })
      .where(
        and(
          inArray(payout.legalEntityId, [sellerId, ...extraSellers]),
          eq(payout.status, "scheduled"),
        ),
      );
  });

  afterAll(async () => {
    await db.delete(domainEvent).where(inArray(domainEvent.aggregateId, payoutIds));
    await db.delete(payoutLine).where(inArray(payoutLine.payoutId, payoutIds));
    await db.delete(payout).where(inArray(payout.id, payoutIds));
    await db.delete(payment).where(inArray(payment.lotId, lotIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db
      .delete(legalEntity)
      .where(inArray(legalEntity.id, [buyerId, sellerId, ...extraSellers]));
    await deleteIdentityUserFixtures(db, [userId]);
  });

  it("Send now: the transfer starts and the books are told once, with the net", async () => {
    const payoutId = await newPayout("95.00");

    const result = await transfers.initiateTransfer(payoutId, {
      expectedNetAmount: "95.00",
      requireSourceCharge: true,
    });

    expect(result.ok).toBe(true);
    expect(await statusOf(payoutId)).toBe("in_transit");
    expect((await billDueEvents(payoutId)).map((e) => e.payload)).toEqual([
      { legalEntityId: sellerId, netAmount: "95.00", currency: "GBP", status: "in_transit" },
    ]);
  });

  it("the bulk run's first attempt that starts the transfer tells the books once", async () => {
    const payoutId = await newPayout("40.00");

    await transfers.initiateTransfer(payoutId, { keepScheduledOnTransferFailure: true });

    expect(await statusOf(payoutId)).toBe("in_transit");
    expect(await billDueEvents(payoutId)).toHaveLength(1);
  });

  it("a transfer Stripe refuses leaves the payout failed and tells the books", async () => {
    const payoutId = await newPayout("30.00");
    createFails = true;
    try {
      await transfers.initiateTransfer(payoutId);
    } finally {
      createFails = false;
    }

    expect(await statusOf(payoutId)).toBe("failed");
    expect((await billDueEvents(payoutId)).map((e) => e.payload)).toEqual([
      { legalEntityId: sellerId, netAmount: "30.00", currency: "GBP", status: "failed" },
    ]);
  });

  it("Retry: a failed payout that is sent again says so again, and the books skip a bill they hold", async () => {
    const payoutId = await newPayout("25.00", "failed");

    await transfers.initiateTransfer(payoutId, { retryFailed: true });

    expect(await statusOf(payoutId)).toBe("in_transit");
    expect((await billDueEvents(payoutId)).map((e) => e.payload)).toEqual([
      { legalEntityId: sellerId, netAmount: "25.00", currency: "GBP", status: "in_transit" },
    ]);
  });

  it("a transfer Stripe already holds for another amount blocks the payout and tells the books", async () => {
    const payoutId = await newPayout("20.00");
    store.push({
      id: `tr_existing_${run}`,
      transfer_group: `payout:${payoutId}`,
      destination: "acct_bill_due",
      amount: 1_900,
      currency: "gbp",
      metadata: { payoutId },
    });

    await transfers.initiateTransfer(payoutId);

    expect(await statusOf(payoutId)).toBe("transfer_blocked");
    expect((await billDueEvents(payoutId)).map((e) => e.payload)).toEqual([
      { legalEntityId: sellerId, netAmount: "20.00", currency: "GBP", status: "transfer_blocked" },
    ]);
  });

  it("adopting or releasing a blocked payout tells the books nothing more", async () => {
    const adopted = await newPayout("21.00");
    const released = await newPayout("22.00", "scheduled", await otherSeller());
    for (const [id, amount] of [
      [adopted, 2_100],
      [released, 2_200],
    ] as const) {
      store.push({
        id: `tr_held_${id.slice(0, 8)}`,
        transfer_group: `payout:${id}`,
        destination: "acct_bill_due",
        amount: amount - 1,
        currency: "gbp",
        metadata: { payoutId: id },
      });
      await transfers.initiateTransfer(id);
      expect(await statusOf(id)).toBe("transfer_blocked");
    }

    await service.adoptBlockedTransfer(userId, adopted, {
      stripeTransferId: `tr_held_${adopted.slice(0, 8)}`,
      reason: "Checked in Stripe",
    });
    await service.releaseBlockedPayout(userId, released, {
      noLiveTransferConfirmed: true,
      reason: "Checked in Stripe",
    });

    expect(await statusOf(adopted)).toBe("in_transit");
    expect(await statusOf(released)).toBe("failed");
    expect(await billDueEvents(adopted)).toHaveLength(1);
    expect(await billDueEvents(released)).toHaveLength(1);
  });

  it("stays silent when the payout is kept open: a failed attempt kept scheduled, an account not ready", async () => {
    const kept = await newPayout("15.00");
    createFails = true;
    try {
      await transfers.initiateTransfer(kept, { keepScheduledOnTransferFailure: true });
    } finally {
      createFails = false;
    }
    const notReady = await newPayout("16.00", "scheduled", await otherSeller());
    connectReady = false;
    try {
      await transfers.initiateTransfer(notReady);
    } finally {
      connectReady = true;
    }

    expect(await statusOf(kept)).toBe("scheduled");
    expect(await statusOf(notReady)).toBe("scheduled");
    expect(await billDueEvents(kept)).toHaveLength(0);
    expect(await billDueEvents(notReady)).toHaveLength(0);
  });

  it("stays silent for a payout that owes nothing or less than nothing", async () => {
    const zero = await newPayout("0.00");
    const negative = await newPayout("-10.00", "scheduled", await otherSeller());

    await transfers.initiateTransfer(zero);
    await transfers.initiateTransfer(negative);

    expect(await statusOf(zero)).toBe("paid");
    expect(await statusOf(negative)).toBe("clawback_pending");
    expect(await billDueEvents(zero)).toHaveLength(0);
    expect(await billDueEvents(negative)).toHaveLength(0);
  });

  it("two exits at once tell the books once: only one press moves the payout", async () => {
    const payoutId = await newPayout("50.00");

    const outcomes = await Promise.all([
      transfers.initiateTransfer(payoutId, { expectedNetAmount: "50.00" }),
      transfers.initiateTransfer(payoutId, { expectedNetAmount: "50.00" }),
      transfers.initiateTransfer(payoutId, { expectedNetAmount: "50.00" }),
    ]);

    expect(outcomes.filter((o) => o.ok)).toHaveLength(1);
    expect(store.filter((t) => t.transfer_group === `payout:${payoutId}`)).toHaveLength(1);
    expect(await billDueEvents(payoutId)).toHaveLength(1);
  });

  it("Mark paid today: a payout paid by hand from open writes payout.paid, which carries the bill", async () => {
    const payoutId = await newPayout("60.00");

    await service.markPaid(userId, payoutId, {
      stripeTransferId: `tr_by_hand_${run}`,
      reason: "Matched to the Stripe dashboard",
    });

    expect(await statusOf(payoutId)).toBe("paid");
    const paid = await db
      .select({ eventType: domainEvent.eventType })
      .from(domainEvent)
      .where(eq(domainEvent.aggregateId, payoutId));
    expect(paid.map((e) => e.eventType)).toEqual(["payout.paid"]);
  });

  it("a Stripe transfer event paying an open payout writes payout.paid, which carries the bill", async () => {
    const payoutId = await newPayout("70.00");

    await service.reconcileStripeTransfer({
      payoutId,
      stripeTransferId: `tr_event_${run}`,
      status: "paid",
    });

    expect(await statusOf(payoutId)).toBe("paid");
    const eventTypes = await db
      .select({ eventType: domainEvent.eventType })
      .from(domainEvent)
      .where(eq(domainEvent.aggregateId, payoutId));
    expect(eventTypes.map((e) => e.eventType)).toEqual(["payout.paid"]);
  });
});
