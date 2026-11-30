import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { bidUserProfile, legalEntity, lot, payment, paymentRefund } from "@auction/db/schema";
import {
  DrizzleAdminManualReviewPaymentReader,
  DrizzlePaymentRefundRepository,
} from "@auction/persistence/repositories";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/** Which held payments the review queue offers a refund for, and for how much. */
describe.skipIf(!HAS_DB)("manual review queue: money held and refundable (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const reader = new DrizzleAdminManualReviewPaymentReader(db);
  const refunds = new DrizzlePaymentRefundRepository(db);
  const run = randomUUID().slice(0, 8);
  const buyerId = `mr-held-${run}`;
  const [sellerEntityId, buyerEntityId] = [randomUUID(), randomUUID()];
  const lotIds: string[] = [];
  const paymentIds: string[] = [];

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
  });

  afterAll(async () => {
    await db.delete(paymentRefund).where(inArray(paymentRefund.paymentId, paymentIds));
    await db.delete(payment).where(inArray(payment.id, paymentIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [sellerEntityId, buyerEntityId]));
    await db.delete(bidUserProfile).where(eq(bidUserProfile.userId, buyerId));
    await deleteIdentityUserFixtures(db, [buyerId]);
  });

  async function seedHeld(over: Partial<typeof payment.$inferInsert>) {
    const lotId = randomUUID();
    const now = new Date();
    await db.insert(lot).values({
      id: lotId,
      sellerLegalEntityId: sellerEntityId,
      title: `Held ${run}`,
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
        status: "requires_manual_review",
        ...over,
      })
      .returning({ id: payment.id });
    if (!row) throw new Error("payment was not stored");
    paymentIds.push(row.id);
    return row.id;
  }

  const listed = async (id: string) =>
    (await reader.listManualReviewPaymentRows()).find((r) => r.paymentId === id);

  it("offers no refund for an invoice that only had a checkout opened", async () => {
    const onlyIntent = await seedHeld({ stripePaymentIntentId: `pi_${run}` });
    const emptyCharge = await seedHeld({ stripePaymentIntentId: `pi_${run}b`, stripeChargeId: "" });

    expect((await listed(onlyIntent))?.moneyHeld).toBe(false);
    expect((await listed(emptyCharge))?.moneyHeld).toBe(false);
  });

  it("offers a refund once a charge is recorded or a transfer has arrived", async () => {
    const charged = await seedHeld({ stripeChargeId: `ch_${run}` });
    const transferred = await seedHeld({ transferReceivedPence: 5_000 });

    expect((await listed(charged))?.moneyHeld).toBe(true);
    expect((await listed(transferred))?.moneyHeld).toBe(true);
  });

  it("offers what is left after an earlier refund, and nothing once it is all back", async () => {
    const partly = await seedHeld({ stripeChargeId: `ch_${run}p` });
    const fully = await seedHeld({ stripeChargeId: `ch_${run}f` });
    for (const [paymentId, pence] of [
      [partly, 4_000],
      [fully, 10_000],
    ] as const) {
      await db.transaction(async (tx) => {
        await refunds.recordInTransaction(tx as never, {
          paymentId,
          idempotencyKey: `evt_${randomUUID()}`,
          amountPence: pence,
          currency: "GBP",
          source: "card_webhook",
        });
      });
    }

    expect((await listed(partly))?.refundablePence).toBe(6_000);
    expect((await listed(fully))?.refundablePence).toBe(0);
  });
});
