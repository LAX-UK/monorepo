import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { legalEntity, lot, payment, paymentGroup, user } from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzlePayoutRepository } from "./drizzle-payout.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * A payment marked captured by hand, with no Stripe charge and no payment intent, has no money in
 * it, even when it sits in an open "Pay several" group (the group link is written when the checkout
 * starts, before any money moves). The payout run neither reads, locks nor lists it, so the seller is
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

        async function capturedSale(
          seller: string,
          withMoney: boolean,
          group?: { id: string; intent?: string },
        ) {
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
              ...(group
                ? {
                    paymentGroupId: group.id,
                    stripePaymentIntentId: group.intent ?? null,
                  }
                : {}),
            })
            .returning({ id: payment.id });
          if (!paid) throw new Error("payment not stored");
          return paid.id;
        }

        const [openGroup] = await tx
          .insert(paymentGroup)
          .values({
            buyerLegalEntityId: buyer,
            createdByUserId: buyerId,
            status: "open",
            totalAmount: "7750.00",
            checkoutRail: "card",
          })
          .returning({ id: paymentGroup.id });
        if (!openGroup) throw new Error("group not stored");

        const backed = await capturedSale(sellerA, true);
        // A real group settlement captures each member with the group's payment intent.
        const groupPaid = await capturedSale(sellerA, false, {
          id: openGroup.id,
          intent: `pi_${tag}`,
        });
        await capturedSale(sellerA, false);
        await capturedSale(sellerB, false);
        // Marked paid by hand inside an open group: no charge, no intent, no money.
        await capturedSale(sellerB, false, { id: openGroup.id });

        const repo = new DrizzlePayoutRepository(tx as unknown as Database);
        expect((await repo.findUnlinkedCapturedPayments(sellerA)).map((p) => p.id).sort()).toEqual(
          [backed, groupPaid].sort(),
        );
        expect((await repo.lockPendingPayments(sellerA)).sort()).toEqual(
          [backed, groupPaid].sort(),
        );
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
