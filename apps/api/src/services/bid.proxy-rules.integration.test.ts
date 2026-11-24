import { createDb } from "@auction/db";
import { bid, legalEntity, legalEntityMember, lot } from "@auction/db/schema";
import { DrizzleRepositoryFactory } from "@auction/persistence/repositories";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LotStrategyFactory } from "../strategies/strategy.factory.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../testing/identity-user-fixtures.js";
import { AutoBidService } from "./auto-bid.service.js";
import { BidService } from "./bid.service.js";
import { NotificationFactory } from "./notification.factory.js";
import { NotificationService } from "./notification.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * Proxy-bidding rules against real Postgres: ties, the reserve and raised maximums, through the
 * same BidService the API uses, then read back the way the close step reads bids.
 */
describe.skipIf(!HAS_DB)("proxy bidding rules (integration)", () => {
  const users = { seller: "pxr_seller_u", a: "pxr_a_u", b: "pxr_b_u" } as const;
  const entities = {
    seller: "a1111111-1111-4111-8111-111111111111",
    a: "a2222222-2222-4222-8222-222222222221",
    b: "a2222222-2222-4222-8222-222222222222",
  } as const;
  const lotId = "a3333333-3333-4333-8333-333333333333";
  type Who = "a" | "b";

  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repos = new DrizzleRepositoryFactory(db);
  const service = new BidService({
    repos,
    strategyFactory: new LotStrategyFactory(),
    cache: { set: async () => {}, get: async () => null, del: async () => {} },
    notifications: new NotificationService(
      { notifyBidPlaced: async () => {} },
      {
        notifyLotExtended: async () => {},
        notifyLotEnded: async () => {},
        notifyProxyCancelled: async () => {},
      },
    ),
    notificationFactory: new NotificationFactory(),
    lotJobs: null,
  });
  const autoBids = new AutoBidService({
    repos,
    bidPlacer: service,
    bidEligibility: null,
    legalEntityRepository: {} as never,
  });

  async function cleanupFixture(): Promise<void> {
    const entityIds = Object.values(entities)
      .map((id) => `'${id}'::uuid`)
      .join(", ");
    await db.delete(bid).where(eq(bid.lotId, lotId));
    await db.delete(lot).where(eq(lot.id, lotId));
    await db
      .delete(legalEntityMember)
      .where(sql`${legalEntityMember.legalEntityId} IN (${sql.raw(entityIds)})`);
    await db.delete(legalEntity).where(sql`${legalEntity.id} IN (${sql.raw(entityIds)})`);
    await deleteIdentityUserFixtures(db, Object.values(users));
  }

  async function seed(reservePrice: string | null): Promise<void> {
    const t = new Date();
    await seedIdentityUserFixtures(
      db,
      Object.values(users).map((id) => ({
        id,
        name: id,
        email: `${id}@integration.test`,
        createdAt: t,
        updatedAt: t,
      })),
    );
    await db.insert(legalEntity).values(
      (["seller", "a", "b"] as const).map((key) => ({
        id: entities[key],
        displayName: key,
        kind: key === "seller" ? ("organisation" as const) : ("individual" as const),
        subkind: key === "seller" ? ("gallery" as const) : ("private_collector" as const),
        createdByUserId: users[key],
        status: "approved" as const,
        createdAt: t,
        updatedAt: t,
      })),
    );
    await db.insert(legalEntityMember).values(
      (["seller", "a", "b"] as const).map((key) => ({
        legalEntityId: entities[key],
        userId: users[key],
        role: "owner" as const,
        isPrimaryAdmin: true,
        acceptedAt: t,
        createdAt: t,
      })),
    );
    await db.insert(lot).values({
      id: lotId,
      sellerLegalEntityId: entities.seller,
      title: "Proxy rules lot",
      images: [],
      auctionType: "english",
      startingPrice: "100.00",
      currentPrice: "100.00",
      reservePrice,
      minBidIncrement: "10.00",
      autoBidStepMin: "10.00",
      startTime: new Date(t.getTime() - 86_400_000),
      endTime: new Date(t.getTime() + 86_400_000),
      status: "active",
      createdAt: t,
      updatedAt: t,
    });
  }

  async function place(who: Who, amount: number, maxAutoBidAmount?: number): Promise<void> {
    const result = await service.placeBid({
      placedByUserId: users[who],
      buyerLegalEntityId: entities[who],
      lotId,
      amount,
      ...(maxAutoBidAmount ? { maxAutoBidAmount, autoBidStepAmount: 10 } : {}),
    });
    if (result.isErr()) throw result.error;
  }

  async function standing(): Promise<{ leader: string | undefined; price: string | undefined }> {
    const [winning] = await db
      .select({ bidderId: bid.bidderId })
      .from(bid)
      .where(sql`${bid.lotId} = ${lotId}::uuid AND ${bid.isWinning} = true`);
    const [row] = await db.select({ price: lot.currentPrice }).from(lot).where(eq(lot.id, lotId));
    return { leader: winning?.bidderId, price: row?.price };
  }

  /** What the close step would pick: the first bid of each ordering it uses. */
  async function closeWinners(reservePrice: string | null): Promise<(string | undefined)[]> {
    const settlement = await repos.root.bid.listForLotSettlement(lotId, 100);
    const eligible = await repos.root.bid.findEligibleBidsForLotClose(lotId, {
      sellerLegalEntityId: entities.seller,
      reservePrice,
      sort: "english",
    });
    return [settlement[0]?.bidderId, eligible[0]?.bidderId];
  }

  beforeEach(cleanupFixture);
  afterEach(cleanupFixture);

  it("an equal plain bid does not take the lead from an earlier maximum (P1-1)", async () => {
    await seed(null);
    await place("a", 110, 200);
    await place("b", 200);

    expect(await standing()).toEqual({ leader: users.a, price: "200.00" });
    expect(await closeWinners(null)).toEqual([users.a, users.a]);
  });

  it("an equal maximum set later does not take the lead (P1-1, P1-3)", async () => {
    await seed(null);
    await place("a", 110, 300);
    await place("b", 120, 300);

    expect(await standing()).toEqual({ leader: users.a, price: "300.00" });
    expect(await closeWinners(null)).toEqual([users.a, users.a]);
  });

  it("a sole maximum above the reserve lifts the price to the reserve (P1-2)", async () => {
    await seed("500.00");
    await place("a", 110, 1000);

    expect(await standing()).toEqual({ leader: users.a, price: "500.00" });
    expect(await closeWinners("500.00")).toEqual([users.a, users.a]);
  });

  it("a maximum over a rival below the reserve is lifted to the reserve (P1-2)", async () => {
    await seed("500.00");
    await place("b", 110);
    await place("a", 120, 1000);

    expect(await standing()).toEqual({ leader: users.a, price: "500.00" });
  });

  it("a maximum below the reserve is left alone (P1-2)", async () => {
    await seed("500.00");
    await place("a", 110, 450);

    expect(await standing()).toEqual({ leader: users.a, price: "110.00" });
  });

  it("a maximum raised to match a rival counts from the raise, not the first bid (P1-3)", async () => {
    await seed(null);
    await place("a", 110, 150);
    await place("b", 120, 300);
    await place("a", 170, 300);

    expect(await standing()).toEqual({ leader: users.b, price: "300.00" });
  });

  it("a maximum raised while leading restarts its time; an unchanged one keeps it (P1-3)", async () => {
    await seed(null);
    await place("a", 110, 300);
    await place("b", 120, 200);
    const states = () => repos.root.bid.listBidderCeilingStates(lotId);
    const before = (await states()).find((s) => s.bidderId === users.a)?.ceilingSetAt;

    // Same maximum, new step: the tie-break time stays.
    await repos.root.bid.updateProxySettingsForBidderOnLot(lotId, users.a, {
      maxAutoBidAmount: "300.00",
      autoBidStepAmount: "20.00",
    });
    expect((await states()).find((s) => s.bidderId === users.a)?.ceilingSetAt).toEqual(before);

    // A new maximum: the time is now, later than the rival's.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await repos.root.bid.updateProxySettingsForBidderOnLot(lotId, users.a, {
      maxAutoBidAmount: "500.00",
      autoBidStepAmount: "10.00",
    });
    const after = (await states()).find((s) => s.bidderId === users.a)?.ceilingSetAt;
    expect(after?.getTime()).toBeGreaterThan(before?.getTime() ?? Number.POSITIVE_INFINITY);
  });

  it("a leader raising their maximum to the reserve lifts the price to it (P1-2)", async () => {
    await seed("500.00");
    await place("a", 110, 400);

    const result = await autoBids.setAutoBid({
      lotId,
      placedByUserId: users.a,
      buyerLegalEntityId: entities.a,
      maxAutoBidAmount: 600,
      autoBidStepAmount: 10,
    });
    expect(result.isOk()).toBe(true);

    expect(await standing()).toEqual({ leader: users.a, price: "500.00" });
  });
});
