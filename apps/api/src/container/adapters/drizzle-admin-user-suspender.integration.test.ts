import { createDb } from "@auction/db";
import {
  absenteeBid,
  bid,
  bidIdentityDirectory,
  bidUserProfile,
  domainEvent,
  legalEntity,
  legalEntityMember,
  lot,
} from "@auction/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { DrizzleAdminUserSuspender } from "./drizzle-admin-user-suspender.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("DrizzleAdminUserSuspender standing instructions (integration)", () => {
  const ids = { seller: "susp_seller_u", alice: "susp_alice_u", bob: "susp_bob_u" };
  const userIds = Object.values(ids);
  const sellerLeId = "77777777-7777-4777-8777-777777777771";
  const aliceLeId = "77777777-7777-4777-8777-777777777772";
  const bobLeId = "77777777-7777-4777-8777-777777777773";
  const entityIds = [sellerLeId, aliceLeId, bobLeId];
  const activeLot = "77777777-7777-4777-8777-777777777781";
  const scheduledLot = "77777777-7777-4777-8777-777777777782";
  const lotIds = [activeLot, scheduledLot];

  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const suspender = new DrizzleAdminUserSuspender(db, { revokeAllForUser: async () => 3 });

  async function cleanup(): Promise<void> {
    await db.delete(domainEvent).where(inArray(domainEvent.aggregateId, [...lotIds, ...userIds]));
    await db.delete(absenteeBid).where(inArray(absenteeBid.lotId, lotIds));
    await db.delete(bid).where(inArray(bid.lotId, lotIds));
    await db.delete(lot).where(inArray(lot.id, lotIds));
    await db.delete(legalEntityMember).where(inArray(legalEntityMember.legalEntityId, entityIds));
    await db.delete(legalEntity).where(inArray(legalEntity.id, entityIds));
    await db.delete(bidUserProfile).where(inArray(bidUserProfile.userId, userIds));
    await db.delete(bidIdentityDirectory).where(inArray(bidIdentityDirectory.subjectId, userIds));
    await deleteIdentityUserFixtures(db, userIds);
  }

  beforeEach(async () => {
    await cleanup();
    const t = new Date();
    await seedIdentityUserFixtures(
      db,
      userIds.map((id) => ({ id, name: id, email: `${id}@integration.test` })),
    );
    await db.insert(bidIdentityDirectory).values(
      userIds.map((id) => ({
        subjectId: id,
        email: `${id}@integration.test`,
        name: id,
        identityCreatedAt: t,
      })),
    );
    const owners: Array<[string, string]> = [
      [sellerLeId, ids.seller],
      [aliceLeId, ids.alice],
      [bobLeId, ids.bob],
    ];
    await db.insert(legalEntity).values(
      owners.map(([id, owner]) => ({
        id,
        displayName: owner,
        kind: "individual" as const,
        subkind: "private_collector" as const,
        createdByUserId: owner,
        status: "approved" as const,
      })),
    );
    await db.insert(legalEntityMember).values(
      owners.map(([legalEntityId, userId]) => ({
        legalEntityId,
        userId,
        role: "owner" as const,
        acceptedAt: t,
      })),
    );
    await db.insert(lot).values(
      [
        [activeLot, "active"],
        [scheduledLot, "scheduled"],
      ].map(([id, status]) => ({
        id: id as string,
        sellerLegalEntityId: sellerLeId,
        title: "Suspension lot",
        images: [],
        auctionType: "english" as const,
        startingPrice: "100.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: new Date(t.getTime() - 86_400_000),
        endTime: new Date(t.getTime() + 86_400_000),
        status: status as "active" | "scheduled",
      })),
    );
  });

  afterEach(cleanup);

  const seedBid = (bidderId: string, leId: string, maxAutoBidAmount: string | null) =>
    db.insert(bid).values({
      lotId: activeLot,
      bidderId,
      buyerLegalEntityId: leId,
      amount: "110.00",
      isWinning: bidderId === ids.alice,
      isAutoBid: maxAutoBidAmount != null,
      maxAutoBidAmount,
      autoBidStepAmount: maxAutoBidAmount != null ? "10.00" : null,
    });

  const seedAbsentee = (userId: string, leId: string, lotId: string) =>
    db.insert(absenteeBid).values({ lotId, userId, buyerLegalEntityId: leId, maxAmount: "500.00" });

  it("clears the suspended account's proxy maximum and records why, leaving others untouched", async () => {
    await seedBid(ids.alice, aliceLeId, "500.00");
    await seedBid(ids.bob, bobLeId, "400.00");

    await suspender.suspendMany({
      userIds: [ids.alice],
      reason: "test",
      actorUserId: ids.seller,
      bulk: false,
    });

    const rows = await db.select().from(bid).where(eq(bid.lotId, activeLot));
    const byUser = new Map(rows.map((r) => [r.bidderId, r]));
    expect(byUser.get(ids.alice)?.maxAutoBidAmount).toBeNull();
    expect(byUser.get(ids.alice)?.isAutoBid).toBe(false);
    expect(byUser.get(ids.bob)?.maxAutoBidAmount).toBe("400.00");
    const events = await db
      .select({ payload: domainEvent.payload })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.aggregateId, activeLot),
          eq(domainEvent.eventType, "bid.proxy_cancelled"),
        ),
      );
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toMatchObject({
      bidderUserId: ids.alice,
      reason: "account_suspended",
    });
  });

  it("adds the number of sign-ins ended to the suspension's audit entry", async () => {
    await suspender.suspendMany({
      userIds: [ids.alice],
      reason: "test",
      actorUserId: ids.seller,
      bulk: false,
    });

    const [event] = await db
      .select({ payload: domainEvent.payload })
      .from(domainEvent)
      .where(
        and(
          eq(domainEvent.aggregateId, ids.alice),
          eq(domainEvent.eventType, "bid.user_suspended"),
        ),
      );
    expect(event?.payload).toEqual({ reason: "test", bulk: false, sessionsEnded: 3 });
  });

  it("voids the suspended account's scheduled absentee bids and keeps everyone else's", async () => {
    await seedAbsentee(ids.alice, aliceLeId, scheduledLot);
    await seedAbsentee(ids.bob, bobLeId, scheduledLot);

    await suspender.suspendMany({
      userIds: [ids.alice],
      reason: "test",
      actorUserId: ids.seller,
      bulk: false,
    });

    const rows = await db.select().from(absenteeBid).where(eq(absenteeBid.lotId, scheduledLot));
    const byUser = new Map(rows.map((r) => [r.userId, r]));
    expect(byUser.get(ids.alice)).toMatchObject({
      status: "voided",
      cancellationReason: "account_suspended",
    });
    expect(byUser.get(ids.alice)?.cancelledAt).toBeInstanceOf(Date);
    expect(byUser.get(ids.bob)?.status).toBe("scheduled");
  });
});
