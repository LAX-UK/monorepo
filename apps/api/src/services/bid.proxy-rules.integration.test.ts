import {
  AbsenteeBidService,
  NO_LOT_ENDED_SELLER_NOTICE,
  createAbsenteeReplayBacklog,
} from "@auction/bidding-runtime";
import { createDb } from "@auction/db";
import { absenteeBid, bid, legalEntity, legalEntityMember, lot } from "@auction/db/schema";
import {
  DrizzleAbsenteeBidRepository,
  DrizzleRepositoryFactory,
} from "@auction/persistence/repositories";
import { DEFAULT_ANTI_SNIPING_EXTENSION_MS } from "@auction/validators";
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
  const broadcasts: unknown[] = [];
  const service = new BidService({
    repos,
    strategyFactory: new LotStrategyFactory(),
    cache: { set: async () => {}, get: async () => null, del: async () => {} },
    notifications: new NotificationService(
      {
        notifyBidPlaced: async (...args: unknown[]) => {
          broadcasts.push(args);
        },
      },
      {
        notifyLotExtended: async () => {},
        notifyLotEnded: async () => {},
        notifyProxyCancelled: async () => {},
      },
    ),
    notificationFactory: new NotificationFactory(),
    lotJobs: null,
    lotEndedSellerNotice: NO_LOT_ENDED_SELLER_NOTICE,
  });
  const autoBids = new AutoBidService({
    repos,
    bidPlacer: service,
    prePlacement: null,
  });

  async function cleanupFixture(): Promise<void> {
    const entityIds = Object.values(entities)
      .map((id) => `'${id}'::uuid`)
      .join(", ");
    broadcasts.length = 0;
    await db.delete(absenteeBid).where(eq(absenteeBid.lotId, lotId));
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

  it("a leader's reserve lift is broadcast and extends the end time inside the anti-snipe window", async () => {
    await seed("500.00");
    await place("a", 110, 400);
    const nearEnd = new Date(Date.now() + 30_000);
    await db.update(lot).set({ endTime: nearEnd }).where(eq(lot.id, lotId));
    broadcasts.length = 0;

    const result = await autoBids.setAutoBid({
      lotId,
      placedByUserId: users.a,
      buyerLegalEntityId: entities.a,
      maxAutoBidAmount: 600,
      autoBidStepAmount: 10,
    });
    expect(result.isOk()).toBe(true);

    expect(await standing()).toEqual({ leader: users.a, price: "500.00" });
    expect(broadcasts).toHaveLength(1);
    const [row] = await db.select({ endTime: lot.endTime }).from(lot).where(eq(lot.id, lotId));
    expect(row?.endTime.getTime()).toBeGreaterThan(nearEnd.getTime());
  });

  it("a leader's reserve lift keeps the tie time of an unchanged maximum (P1-3)", async () => {
    await seed("500.00");
    await place("a", 110, 400);
    const states = () => repos.root.bid.listBidderCeilingStates(lotId);
    const before = (await states()).find((s) => s.bidderId === users.a)?.ceilingSetAt;
    // Staff lower the reserve below the leader's maximum, which the leader then re-confirms unchanged.
    await db.update(lot).set({ reservePrice: "300.00" }).where(eq(lot.id, lotId));
    await new Promise((resolve) => setTimeout(resolve, 20));

    const result = await autoBids.setAutoBid({
      lotId,
      placedByUserId: users.a,
      buyerLegalEntityId: entities.a,
      maxAutoBidAmount: 400,
      autoBidStepAmount: 10,
    });
    expect(result.isErr() ? result.error.message : "ok").toBe("ok");

    expect(await standing()).toEqual({ leader: users.a, price: "300.00" });
    expect((await states()).find((s) => s.bidderId === users.a)?.ceilingSetAt).toEqual(before);
  });

  it("a maximum the leader lowers is respected when the price is lifted to the reserve (R3-P1-2)", async () => {
    await seed("1200.00");
    await place("a", 110, 1000);
    // Staff lower the reserve; the leader then lowers their own maximum to one that reaches it.
    await db.update(lot).set({ reservePrice: "500.00" }).where(eq(lot.id, lotId));

    const result = await autoBids.setAutoBid({
      lotId,
      placedByUserId: users.a,
      buyerLegalEntityId: entities.a,
      maxAutoBidAmount: 800,
      autoBidStepAmount: 10,
    });
    expect(result.isErr() ? result.error.message : "ok").toBe("ok");
    expect(await standing()).toEqual({ leader: users.a, price: "500.00" });

    const states = await repos.root.bid.listBidderCeilingStates(lotId);
    expect(states.find((s) => s.bidderId === users.a)?.ceiling).toBe("800.00");

    // A rival bidding past the new maximum must take the lead: the old, higher maximum is gone.
    await place("b", 900);
    expect((await standing()).leader).toBe(users.b);
    expect(Number((await standing()).price)).toBeLessThanOrEqual(900);
  });

  it("concurrent identical leader raises lift the reserve once (R1)", async () => {
    await seed("500.00");
    await place("a", 110, 400);
    const nearEnd = new Date(Date.now() + 30_000);
    await db.update(lot).set({ endTime: nearEnd }).where(eq(lot.id, lotId));
    broadcasts.length = 0;

    // Hold both requests until each has read the lot, so both decide to lift from the same view.
    let arrived = 0;
    let release: () => void = () => {};
    const bothRead = new Promise<void>((resolve) => {
      release = resolve;
    });
    const gated = new AutoBidService({
      repos,
      bidPlacer: {
        placeBid: async (input) => {
          arrived += 1;
          if (arrived >= 2) release();
          await bothRead;
          return service.placeBid(input);
        },
      },
      prePlacement: null,
    });
    const raise = () =>
      gated.setAutoBid({
        lotId,
        placedByUserId: users.a,
        buyerLegalEntityId: entities.a,
        maxAutoBidAmount: 600,
        autoBidStepAmount: 10,
      });
    const results = await Promise.all([raise(), raise()]);
    expect(results.map((r) => (r.isErr() ? r.error.message : "ok"))).toEqual(["ok", "ok"]);

    expect(await standing()).toEqual({ leader: users.a, price: "500.00" });
    const lifted = await db
      .select({ id: bid.id })
      .from(bid)
      .where(sql`${bid.lotId} = ${lotId}::uuid AND ${bid.amount} = 500`);
    expect(lifted).toHaveLength(1);
    expect(broadcasts).toHaveLength(1);
    const [row] = await db.select({ endTime: lot.endTime }).from(lot).where(eq(lot.id, lotId));
    const extendedBy = (row?.endTime.getTime() ?? 0) - nearEnd.getTime();
    expect(extendedBy).toBeGreaterThan(0);
    expect(extendedBy).toBeLessThanOrEqual(DEFAULT_ANTI_SNIPING_EXTENSION_MS);
  });

  it("a repeated leader raise after the lift only saves the settings (R1)", async () => {
    await seed("500.00");
    await place("a", 110, 400);
    const raise = (max: number) =>
      autoBids.setAutoBid({
        lotId,
        placedByUserId: users.a,
        buyerLegalEntityId: entities.a,
        maxAutoBidAmount: max,
        autoBidStepAmount: 10,
      });
    expect((await raise(600)).isOk()).toBe(true);
    broadcasts.length = 0;
    expect((await raise(700)).isOk()).toBe(true);

    expect(await standing()).toEqual({ leader: users.a, price: "500.00" });
    expect(broadcasts).toHaveLength(0);
    const [own] = await db
      .select({ max: bid.maxAutoBidAmount })
      .from(bid)
      .where(sql`${bid.lotId} = ${lotId}::uuid AND ${bid.bidderId} = ${users.a}`)
      .orderBy(sql`${bid.maxAutoBidAmount} DESC NULLS LAST`);
    expect(Number(own?.max)).toBe(700);
  });

  it("absentee replay stamps the maximum with the booking time (P2-3)", async () => {
    await seed(null);
    const booked = new Date(Date.now() - 3_600_000);
    booked.setMilliseconds(0);
    await db.insert(absenteeBid).values({
      lotId,
      userId: users.a,
      buyerLegalEntityId: entities.a,
      maxAmount: "300.00",
      placedAt: booked,
    });
    const replay = new AbsenteeBidService(
      new DrizzleAbsenteeBidRepository(db),
      service,
      repos.root.lot,
      {} as never,
      repos.root.bid,
      null,
      {} as never,
    );
    await replay.replayScheduledForLot(lotId);

    const states = await repos.root.bid.listBidderCeilingStates(lotId);
    expect(states.find((s) => s.bidderId === users.a)?.ceilingSetAt).toEqual(booked);
  });

  describe("the sweep that places maximums a lot's opening left behind", () => {
    const absentees = new DrizzleAbsenteeBidRepository(db);

    /** What a lifecycle tick does: find open lots that await replay and replay each. */
    async function sweep(): Promise<void> {
      const replay = new AbsenteeBidService(
        absentees,
        service,
        repos.root.lot,
        {} as never,
        repos.root.bid,
        null,
        {} as never,
      );
      const lotIds = await createAbsenteeReplayBacklog(absentees).listLotIdsAwaitingReplay(1000);
      if (lotIds.includes(lotId)) await replay.replayScheduledForLot(lotId);
    }

    async function absenteeRow() {
      const [row] = await db.select().from(absenteeBid).where(eq(absenteeBid.lotId, lotId));
      return row;
    }

    it("places a scheduled maximum that is waiting on an open lot", async () => {
      await seed(null);
      await db.insert(absenteeBid).values({
        lotId,
        userId: users.a,
        buyerLegalEntityId: entities.a,
        maxAmount: "300.00",
      });

      await sweep();

      expect((await absenteeRow())?.status).toBe("executed");
      expect((await standing()).leader).toBe(users.a);
      const placed = await db.select().from(bid).where(eq(bid.lotId, lotId));
      await sweep();
      expect(await db.select().from(bid).where(eq(bid.lotId, lotId))).toHaveLength(placed.length);
    });

    it("settles a maximum on a lot past its end as lost, without bidding", async () => {
      await seed(null);
      await db
        .update(lot)
        .set({ endTime: new Date(Date.now() - 60_000) })
        .where(eq(lot.id, lotId));
      await db.insert(absenteeBid).values({
        lotId,
        userId: users.a,
        buyerLegalEntityId: entities.a,
        maxAmount: "300.00",
      });

      await sweep();

      expect(await absenteeRow()).toMatchObject({
        status: "lost",
        cancellationReason: "lot_closed",
      });
      expect(await db.select().from(bid).where(eq(bid.lotId, lotId))).toHaveLength(0);
    });

    it("returns a maximum stuck executing with no bid to scheduled, then places it", async () => {
      await seed(null);
      await db.insert(absenteeBid).values({
        lotId,
        userId: users.a,
        buyerLegalEntityId: entities.a,
        maxAmount: "300.00",
        status: "executing",
        executingAt: new Date(Date.now() - 20 * 60_000),
      });

      await sweep();

      expect((await absenteeRow())?.status).toBe("executed");
      expect((await standing()).leader).toBe(users.a);
    });
  });

  it("scheduled absentee bids with equal maximums are listed earliest booking first (P2-3)", async () => {
    await seed(null);
    const bookedFirst = new Date(Date.now() - 3_600_000);
    await db.insert(absenteeBid).values({
      lotId,
      userId: users.a,
      buyerLegalEntityId: entities.a,
      maxAmount: "300.00",
      placedAt: new Date(bookedFirst.getTime() + 60_000),
    });
    await db.insert(absenteeBid).values({
      lotId,
      userId: users.b,
      buyerLegalEntityId: entities.b,
      maxAmount: "300.00",
      placedAt: bookedFirst,
    });
    const listed = await new DrizzleAbsenteeBidRepository(db).listScheduledForLot(lotId);
    expect(listed.map((r) => r.userId)).toEqual([users.b, users.a]);
  });

  it("equal absentee maximums: the earlier booking wins whatever the replay order (P2-3)", async () => {
    await seed(null);
    const absentee = new DrizzleAbsenteeBidRepository(db);
    // B booked first, A later, with the same maximum; A's row is stored first, so a replay
    // ordered by amount alone would reach A first.
    const bookedFirst = new Date(Date.now() - 3_600_000);
    await db.insert(absenteeBid).values({
      lotId,
      userId: users.a,
      buyerLegalEntityId: entities.a,
      maxAmount: "300.00",
      placedAt: new Date(bookedFirst.getTime() + 60_000),
    });
    await db.insert(absenteeBid).values({
      lotId,
      userId: users.b,
      buyerLegalEntityId: entities.b,
      maxAmount: "300.00",
      placedAt: bookedFirst,
    });
    const replay = new AbsenteeBidService(
      absentee,
      service,
      repos.root.lot,
      {} as never,
      repos.root.bid,
      null,
      {} as never,
    );
    await replay.replayScheduledForLot(lotId);

    expect(await standing()).toEqual({ leader: users.b, price: "300.00" });
  });

  it("two maximums set in one transaction are told apart by when each was written (P1-3)", async () => {
    await seed(null);
    const [first, second] = await repos.runInTransaction(async ({ bid: bids }) => {
      const one = await bids.create({
        lotId,
        placedByUserId: users.a,
        buyerLegalEntityId: entities.a,
        amount: "110.00",
        isWinning: false,
        isAutoBid: true,
        maxAutoBidAmount: "300.00",
        autoBidStepAmount: "10.00",
      });
      await new Promise((resolve) => setTimeout(resolve, 5));
      const two = await bids.create({
        lotId,
        placedByUserId: users.b,
        buyerLegalEntityId: entities.b,
        amount: "120.00",
        isWinning: false,
        isAutoBid: true,
        maxAutoBidAmount: "300.00",
        autoBidStepAmount: "10.00",
      });
      return [one, two];
    });
    const rows = await db
      .select({ id: bid.id, at: bid.maxAutoBidSetAt })
      .from(bid)
      .where(eq(bid.lotId, lotId));
    const at = (id: string | undefined) => rows.find((r) => r.id === id)?.at?.getTime() ?? 0;
    expect(at(second?.id)).toBeGreaterThan(at(first?.id));
  });

  it("a first maximum on an open lot is placed from the price as locked, and a rival maximum answers it", async () => {
    await seed(null);
    await place("b", 110, 500);

    // The price read before the placement (100) is stale by the time the lot is locked (110): the
    // opening bid is worked out under the lock, so the maximum is not refused as an invalid amount.
    const result = await service.placeBid({
      placedByUserId: users.a,
      buyerLegalEntityId: entities.a,
      lotId,
      amount: 150,
      maxAutoBidAmount: 150,
      openingMaximum: true,
    });

    expect(result.isOk()).toBe(true);
    expect(await standing()).toEqual({ leader: users.b, price: "160.00" });
    // The bid that ended the placement is the rival answer, not the bid of this bidder.
    if (result.isOk()) expect(result.value.buyerLegalEntityId).toBe(entities.b);
  });

  it("a first maximum that cannot reach the next bid is refused with the bid it needs", async () => {
    await seed(null);
    await place("b", 110);

    const result = await service.placeBid({
      placedByUserId: users.a,
      buyerLegalEntityId: entities.a,
      lotId,
      amount: 115,
      maxAutoBidAmount: 115,
      openingMaximum: true,
    });

    expect(result.isErr() && [result.error.code, result.error.details?.nextBidAmount]).toEqual([
      "maximum_below_next_bid",
      "120.00",
    ]);
  });
});
