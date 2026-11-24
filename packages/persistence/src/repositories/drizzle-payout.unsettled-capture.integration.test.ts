import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { legalEntity, lot, payment, user } from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzlePayoutRepository } from "./drizzle-payout.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * A payment marked captured by hand, with no Stripe charge, no payment intent and no group payment
 * behind it, has no money in it. The payout run neither reads, locks nor lists it, so the seller is
 * never paid for it. A captured payment backed by a charge still is. Rolled back.
 */
describe.skipIf(!HAS_DB)("payout run pays only from settled money (integration)", () => {
  it("skips a captured payment with no money behind it", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const rollback = new Error("rollback_test_tx");
    const tag = randomUUID().slice(0, 8);
    const buyerId = `unsettled-capture-buyer-${tag}`;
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

        async function capturedSale(seller: string, withMoney: boolean) {
          const lotId = randomUUID();
          await tx.insert(lot).values({
            id: lotId,
            title: `Unsettled capture ${tag}`,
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
              stripeChargeId: withMoney ? `ch_${lotId}` : null,
            })
            .returning({ id: payment.id });
          if (!paid) throw new Error("payment not stored");
          return paid.id;
        }

        const backed = await capturedSale(sellerA, true);
        await capturedSale(sellerA, false);
        await capturedSale(sellerB, false);

        const repo = new DrizzlePayoutRepository(tx as unknown as Database);
        expect((await repo.findUnlinkedCapturedPayments(sellerA)).map((p) => p.id)).toEqual([
          backed,
        ]);
        expect(await repo.lockPendingPayments(sellerA)).toEqual([backed]);
        const listed = await repo.listLegalEntityIdsWithUnlinkedCapturedPayments();
        expect(listed).toContain(sellerA);
        expect(listed).not.toContain(sellerB);
        expect(await repo.findUnlinkedCapturedPayments(sellerB)).toEqual([]);
        expect(await repo.lockPendingPayments(sellerB)).toEqual([]);
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
