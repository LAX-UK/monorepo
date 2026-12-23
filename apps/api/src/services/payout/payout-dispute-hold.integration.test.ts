import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  disputeCase,
  disputeCaseCandidate,
  legalEntity,
  lot,
  payment,
  payout,
  payoutLine,
} from "@auction/db/schema";
import { ConnectTransferInitiationService } from "@auction/finance-runtime";
import {
  DrizzlePayoutRepository,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mockDomainEventSink } from "../../test/domain-event-sink-mock.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { PayoutStatusTransitionError } from "../interfaces/payout.js";
import { PayoutService } from "../payout.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * A payout already scheduled when a dispute on one of its payments waits for allocation is not
 * sent: the transfer step leaves it scheduled and asks Stripe for nothing, then sends it once the
 * case is allocated.
 */
describe.skipIf(!HAS_DB)("scheduled payouts wait for unallocated disputes (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repo = new DrizzlePayoutRepository(db);
  const runner = new DrizzleTransactionRunner(db);
  const run = randomUUID().slice(0, 8);
  const userId = `dispute-hold-${run}`;
  const buyerId = randomUUID();
  const sellerId = randomUUID();
  const lotId = randomUUID();
  let paymentId: string;
  let payoutId: string;
  let caseId: string;
  let stripeAsked = 0;

  const transfers = new ConnectTransferInitiationService(
    { warn: () => {}, error: () => {}, info: () => {} } as never,
    {
      findLegalEntityById: async () => ({ stripeConnectAccountId: "acct_hold" }),
      findStripeChargeIdByPaymentId: async () => null,
    } as never,
    {
      get: () => ({
        transfers: {
          list: () => {
            stripeAsked += 1;
            throw new Error("stripe_unreachable_in_test");
          },
        },
      }),
    } as never,
    { syncAccountFromStripe: async () => ({ ready: true }) } as never,
    repo,
    { publish: async () => {} } as never,
    undefined,
    { runner, events: { withTx: () => ({ publish: async () => {} }) } },
  );

  beforeAll(async () => {
    const now = new Date();
    await seedIdentityUserFixtures(db, [
      { id: userId, name: "Dispute Hold", email: `${userId}@integration.test` },
    ]);
    await db.insert(legalEntity).values(
      [buyerId, sellerId].map((id, i) => ({
        id,
        displayName: `Dispute Hold ${i}`,
        kind: "individual" as const,
        subkind: "private_collector" as const,
        createdByUserId: userId,
        status: "approved" as const,
      })),
    );
    await db.insert(lot).values({
      id: lotId,
      title: "Dispute hold",
      images: [],
      auctionType: "english",
      startingPrice: "10.00",
      currentPrice: "100.00",
      minBidIncrement: "10.00",
      startTime: new Date(now.getTime() - 3 * 86_400_000),
      endTime: new Date(now.getTime() - 86_400_000),
      status: "ended",
      sellerLegalEntityId: sellerId,
      winnerId: userId,
      buyerLegalEntityId: buyerId,
    });
    const [paid] = await db
      .insert(payment)
      .values({
        lotId,
        buyerId: userId,
        buyerLegalEntityId: buyerId,
        sellerLegalEntityId: sellerId,
        amount: "100.00",
        platformFee: "5.00",
        status: "captured",
        stripeChargeId: `ch_hold_${run}`,
      })
      .returning({ id: payment.id });
    paymentId = paid?.id as string;
    const made = await repo.create({
      legalEntityId: sellerId,
      periodStart: new Date(0),
      periodEnd: now,
      grossAmount: "100.00",
      platformFee: "5.00",
      stripeFee: "0.00",
      netAmount: "95.00",
      currency: "GBP",
    });
    payoutId = made.id;
    await db.insert(payoutLine).values({ payoutId, paymentId, amount: "95.00", kind: "sale" });
    const [dispute] = await db
      .insert(disputeCase)
      .values({
        stripeDisputeId: `du_hold_${run}`,
        stripeChargeId: `ch_hold_${run}`,
        amountPence: 1000,
        currency: "gbp",
        status: "needs_response",
        allocationState: "needs_allocation",
        stripeCreatedAt: now,
        lastEventAt: now,
      })
      .returning({ id: disputeCase.id });
    caseId = dispute?.id as string;
    await db.insert(disputeCaseCandidate).values({ caseId, paymentId });
  });

  afterAll(async () => {
    await db.delete(disputeCaseCandidate).where(eq(disputeCaseCandidate.caseId, caseId));
    await db.delete(disputeCase).where(eq(disputeCase.id, caseId));
    await db.delete(payoutLine).where(eq(payoutLine.payoutId, payoutId));
    await db.delete(payout).where(eq(payout.id, payoutId));
    await db.delete(payment).where(eq(payment.lotId, lotId));
    await db.delete(lot).where(eq(lot.id, lotId));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [buyerId, sellerId]));
    await deleteIdentityUserFixtures(db, [userId]);
  });

  it("keeps the payout scheduled and sends nothing while the case awaits allocation", async () => {
    const result = await transfers.initiateTransfer(payoutId, {
      keepScheduledOnTransferFailure: true,
    });

    expect(result).toEqual({ ok: false, reason: "dispute_awaiting_allocation" });
    expect(stripeAsked).toBe(0);
    const [after] = await db.select().from(payout).where(eq(payout.id, payoutId));
    expect(after).toMatchObject({ status: "scheduled", stripeTransferId: null });
  });

  it("does not let finance mark a held payout paid by hand while the case awaits allocation", async () => {
    const service = new PayoutService(
      repo,
      runner,
      mockDomainEventSink(vi.fn().mockResolvedValue(undefined)),
      undefined,
      (tx) => new DrizzlePayoutRepository(tx),
      () => ({ listProcessorUserIds: async () => [] }),
    );

    await expect(
      service.markPaid(userId, payoutId, {
        stripeTransferId: "tr_by_hand",
        reason: "Matched to the Stripe dashboard",
      }),
    ).rejects.toMatchObject({ code: "payout_held_for_dispute" });
    await expect(
      service.markPaid(userId, payoutId, { stripeTransferId: "tr_by_hand", reason: "x" }),
    ).rejects.toBeInstanceOf(PayoutStatusTransitionError);
    const [after] = await db.select().from(payout).where(eq(payout.id, payoutId));
    expect(after).toMatchObject({ status: "scheduled", stripeTransferId: null });
  });

  it("goes on to the transfer once the case is allocated", async () => {
    await db
      .update(disputeCase)
      .set({ allocationState: "allocated" })
      .where(eq(disputeCase.id, caseId));

    // Past the hold: the stubbed Stripe client is now asked (and refuses).
    await transfers
      .initiateTransfer(payoutId, { keepScheduledOnTransferFailure: true })
      .catch(() => undefined);
    expect(stripeAsked).toBeGreaterThan(0);
  });
});
