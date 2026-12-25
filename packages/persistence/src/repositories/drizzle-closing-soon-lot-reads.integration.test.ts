import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { bid as bidTable, closingSoonEmailLot, legalEntity, lot, user } from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleBidRepository } from "./drizzle-bid.repository.js";
import { DrizzleClosingSoonEmailLotRepository } from "./drizzle-closing-soon-email-lot.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("closing soon lot-scoped reads (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const bids = new DrizzleBidRepository(db);
  const covered = new DrizzleClosingSoonEmailLotRepository(db);
  const tag = randomUUID();
  const userId = `soon-user-${tag}`;
  const entityId = randomUUID();
  const watched = randomUUID();
  const elsewhere = randomUUID();
  const now = new Date();
  const hour = 3_600_000;

  const newLot = (id: string) => ({
    id,
    title: `Soon ${id.slice(0, 4)}`,
    images: [],
    auctionType: "english" as const,
    startingPrice: "100.00",
    currentPrice: "100.00",
    minBidIncrement: "10.00",
    startTime: new Date(now.getTime() - hour),
    endTime: new Date(now.getTime() + hour),
    status: "active" as const,
    sellerLegalEntityId: entityId,
    createdAt: now,
    updatedAt: now,
  });

  beforeAll(async () => {
    await db.insert(user).values({
      id: userId,
      name: userId,
      email: `${userId}@integration.test`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(legalEntity).values({
      id: entityId,
      displayName: `Soon ${entityId.slice(0, 4)}`,
      kind: "individual",
      subkind: "private_collector",
      createdByUserId: userId,
      status: "approved",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(lot).values([newLot(watched), newLot(elsewhere)]);
    // The one bid on the lot is the oldest of the person's bids; 600 newer ones sit on another lot.
    await db.insert(bidTable).values({
      lotId: watched,
      bidderId: userId,
      buyerLegalEntityId: entityId,
      amount: "100.00",
      createdAt: new Date(now.getTime() - 10 * hour),
    });
    await db.insert(bidTable).values(
      Array.from({ length: 600 }, (_, i) => ({
        lotId: elsewhere,
        bidderId: userId,
        buyerLegalEntityId: entityId,
        amount: `${200 + i}.00`,
        createdAt: new Date(now.getTime() - 9 * hour + i * 1000),
      })),
    );
  });

  afterAll(async () => {
    await db.delete(closingSoonEmailLot).where(eq(closingSoonEmailLot.userId, userId));
    await db.delete(bidTable).where(inArray(bidTable.lotId, [watched, elsewhere]));
    await db.delete(lot).where(inArray(lot.id, [watched, elsewhere]));
    await db.delete(legalEntity).where(eq(legalEntity.id, entityId));
    await db.delete(user).where(eq(user.id, userId));
  });

  it("finds a bid on the lot even when 600 newer bids sit on other lots", async () => {
    expect((await bids.listForBidder(userId, 500)).some((b) => b.lotId === watched)).toBe(false);
    const found = await bids.listForBidderOnLots(userId, [watched]);
    expect(found.map((b) => b.lotId)).toEqual([watched]);
    expect(found[0]?.amount).toBe("100.00");
    expect(await bids.listForBidderOnLots(userId, [])).toEqual([]);
  });

  it("remembers the lots an email covered, once each", async () => {
    expect([...(await covered.coveredLotIds(userId, [watched, elsewhere]))]).toEqual([]);
    await covered.markCovered(
      userId,
      [watched, elsewhere],
      `ending_soon_email:${watched}:${userId}`,
    );
    await covered.markCovered(userId, [watched], "another-key");
    const now2 = await covered.coveredLotIds(userId, [watched, elsewhere, randomUUID()]);
    expect([...now2].sort()).toEqual([watched, elsewhere].sort());
    const rows = await db
      .select()
      .from(closingSoonEmailLot)
      .where(eq(closingSoonEmailLot.userId, userId));
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.lotId === watched)?.emailKey).toBe(
      `ending_soon_email:${watched}:${userId}`,
    );
  });
});
