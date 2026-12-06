import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import {
  disputeCase,
  disputeCaseCandidate,
  legalEntity,
  lot,
  payment,
  payoutLine,
  user,
} from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzlePayoutRepository } from "./drizzle-payout.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * A payment on a charge whose dispute still waits for staff to allocate it is held back from the
 * payout run until the case is allocated or ends without a loss; a captured sale beside it is
 * still paid. Rolled back.
 */
describe.skipIf(!HAS_DB)("payout run holds payments of unallocated disputes (integration)", () => {
  it("holds candidates of a case that needs allocation and releases them once allocated", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const rollback = new Error("rollback_test_tx");
    const tag = randomUUID().slice(0, 8);
    const buyerId = `dispute-hold-buyer-${tag}`;
    const sellerA = randomUUID();
    const sellerB = randomUUID();
    const buyer = randomUUID();
    const now = new Date();
    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: buyerId,
          name: "Fixture Buyer",
          email: `${buyerId}@integration.test`,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        });
        for (const id of [sellerA, sellerB, buyer]) {
          await tx.insert(legalEntity).values({
            id,
            displayName: `Entity ${id.slice(0, 4)}`,
            kind: "organisation",
            subkind: "gallery",
            primaryCountry: "GB",
            createdByUserId: buyerId,
          } as typeof legalEntity.$inferInsert);
        }

        async function capturedSale(seller: string) {
          const lotId = randomUUID();
          await tx.insert(lot).values({
            id: lotId,
            title: `Dispute hold ${tag}`,
            images: [],
            auctionType: "english",
            startingPrice: "100.00",
            currentPrice: "6200.00",
            minBidIncrement: "10.00",
            startTime: new Date(Date.now() - 10 * 86_400_000),
            endTime: new Date(Date.now() - 2 * 86_400_000),
            status: "ended",
            sellerLegalEntityId: seller,
            winnerId: buyerId,
            buyerLegalEntityId: buyer,
          });
          const [paid] = await tx
            .insert(payment)
            .values({
              lotId,
              buyerId,
              buyerLegalEntityId: buyer,
              sellerLegalEntityId: seller,
              amount: "7750.00",
              platformFee: "0.00",
              status: "captured",
              // Only a payment backed by money that arrived awaits a payout run.
              stripeChargeId: `ch_pay_${randomUUID()}`,
            })
            .returning({ id: payment.id });
          if (!paid) throw new Error("payment not stored");
          return paid.id;
        }

        const held = await capturedSale(sellerA);
        const free = await capturedSale(sellerA);
        const stripeId = `du_${tag}`;
        const [dispute] = await tx
          .insert(disputeCase)
          .values({
            stripeDisputeId: stripeId,
            stripeChargeId: `ch_${tag}`,
            amountPence: 1000,
            currency: "gbp",
            status: "needs_response",
            allocationState: "needs_allocation",
            stripeCreatedAt: now,
            lastEventAt: now,
          })
          .returning({ id: disputeCase.id });
        if (!dispute) throw new Error("case not stored");
        await tx.insert(disputeCaseCandidate).values({ caseId: dispute.id, paymentId: held });

        const repo = new DrizzlePayoutRepository(tx as unknown as Database);
        const ids = async () =>
          (await repo.findUnlinkedCapturedPayments(sellerA)).map((p) => p.id).sort();
        expect(await ids()).toEqual([free]);
        expect(await repo.lockPendingPayments(sellerA)).toEqual([free]);

        await tx.update(disputeCase).set({ status: "won" }).where(eq(disputeCase.id, dispute.id));
        expect(await ids()).toEqual([free, held].sort());

        await tx
          .update(disputeCase)
          .set({ status: "needs_response", allocationState: "allocated" })
          .where(eq(disputeCase.id, dispute.id));
        expect(await ids()).toEqual([free, held].sort());

        // A payout already made for the held payment (scheduled, not yet sent) is held too, while
        // one with only the free payment is not.
        const heldPayout = await repo.create({
          legalEntityId: sellerA,
          periodStart: new Date(0),
          periodEnd: now,
          grossAmount: "7750.00",
          platformFee: "0.00",
          stripeFee: "0.00",
          netAmount: "7750.00",
          currency: "GBP",
        });
        // Another seller's, since a seller has one open payout.
        const freePayout = await repo.create({
          legalEntityId: sellerB,
          periodStart: new Date(0),
          periodEnd: now,
          grossAmount: "7750.00",
          platformFee: "0.00",
          stripeFee: "0.00",
          netAmount: "7750.00",
          currency: "GBP",
        });
        await tx.insert(payoutLine).values([
          { payoutId: heldPayout.id, paymentId: held, amount: "7750.00", kind: "sale" },
          { payoutId: freePayout.id, paymentId: free, amount: "7750.00", kind: "sale" },
        ]);
        const heldBy = (id: string) => repo.hasLineInUnallocatedDispute(id);
        expect(await heldBy(heldPayout.id)).toBe(false);
        await tx
          .update(disputeCase)
          .set({ allocationState: "needs_allocation" })
          .where(eq(disputeCase.id, dispute.id));
        expect(await heldBy(heldPayout.id)).toBe(true);
        expect(await heldBy(freePayout.id)).toBe(false);
        await tx
          .update(disputeCase)
          .set({ status: "warning_closed" })
          .where(eq(disputeCase.id, dispute.id));
        expect(await heldBy(heldPayout.id)).toBe(false);
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
