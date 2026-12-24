import type { Database } from "@auction/db";
import type { IAntiShillingGuard, IBidRepository } from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { BidError } from "../bid-error.js";
import type { INotificationSender } from "../ports.js";
import { ProxyAutoBidResolver } from "./proxy-auto-bid.resolver.js";
import type { IStandingBidEligibilityValidator } from "./standing-bid-eligibility.validator.js";

const CAT = "c1000001-0000-4000-8000-000000000001";

function mkLot(): Lot {
  const now = new Date();
  return {
    id: "lot-1",
    saleId: null,
    lotNumber: null,
    sellerId: "seller-1",
    sellerLegalEntityId: "seller-le",
    title: "Lot",
    description: null,
    medium: null,
    dimensions: null,
    images: [],
    categoryId: CAT,
    auctionType: "english",
    startingPrice: "100.00",
    reservePrice: null,
    buyNowPrice: null,
    currentPrice: "100.00",
    buyerPremiumRate: "0.25",
    minBidIncrement: "10.00",
    autoBidEnabled: true,
    autoBidStepMin: null,
    autoBidStepMax: null,
    autoBidStepPresets: null,
    dutchDecrementAmount: null,
    dutchDecrementIntervalMs: 60_000,
    dutchLastDecrementAt: null,
    startTime: now,
    endTime: new Date(now.getTime() + 86_400_000),
    status: "active",
    winnerId: null,
    voidedReason: null,
    archivedSeller: false,
    createdAt: now,
    updatedAt: now,
    marketingDetails: {},
  };
}

function mkBid(partial: Partial<Bid> = {}): Bid {
  const now = new Date();
  return {
    id: "bid-manual",
    lotId: "lot-1",
    bidderId: "bidder-b",
    placedByUserId: "bidder-b",
    buyerLegalEntityId: "le-b",
    amount: "120.00",
    isWinning: false,
    isAutoBid: false,
    maxAutoBidAmount: "300.00",
    autoBidStepAmount: "10.00",
    createdAt: now,
    ...partial,
  };
}

describe("ProxyAutoBidResolver.resolve", () => {
  it("logs proxy cancellation notification failures without aborting", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const notifyProxyCancelled = vi.fn().mockRejectedValue(new Error("push unavailable"));
    const notifications = { notifyProxyCancelled } as unknown as INotificationSender;
    const resolver = new ProxyAutoBidResolver(null, notifications, null);

    await (
      resolver as unknown as {
        notifyProxyCancelledSafe: (
          lotId: string,
          bidderUserId: string,
          reason: string,
        ) => Promise<void>;
      }
    ).notifyProxyCancelledSafe("lot-1", "bidder-1", "anti_shilling_violation");

    expect(notifyProxyCancelled).toHaveBeenCalledWith(
      "lot-1",
      "bidder-1",
      "anti_shilling_violation",
    );
    errorSpy.mockRestore();
  });

  it("settles proxy war at runner-up ceiling plus winner step", async () => {
    const t1 = new Date("2026-01-01T10:00:00Z");
    const t2 = new Date("2026-01-01T10:01:00Z");
    const create = vi.fn().mockImplementation(async (row) => ({
      ...mkBid({ id: "proxy-settle", amount: row.amount, isAutoBid: true }),
      ...row,
    }));
    const bids = {
      listBidderCeilingStates: vi.fn().mockResolvedValue([
        {
          bidderId: "bidder-a",
          buyerLegalEntityId: "le-a",
          ceiling: "500.00",
          autoBidStepAmount: "10.00",
          ceilingSetAt: t2,
        },
        {
          bidderId: "bidder-b",
          buyerLegalEntityId: "le-b",
          ceiling: "300.00",
          autoBidStepAmount: "10.00",
          ceilingSetAt: t1,
        },
      ]),
      create,
    } as unknown as IBidRepository;

    const resolver = new ProxyAutoBidResolver(null, {} as INotificationSender, null);
    const result = await resolver.resolve(
      bids,
      "lot-1",
      mkLot(),
      mkBid({ amount: "120.00" }),
      {} as Database,
      [],
    );

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        placedByUserId: "bidder-a",
        amount: "310.00",
        isAutoBid: true,
      }),
    );
    expect(result.amount).toBe("310.00");
  });

  it("tie-breaks equal ceilings by earliest proxy registration", async () => {
    const earlier = new Date("2026-01-01T09:00:00Z");
    const later = new Date("2026-01-01T10:00:00Z");
    const create = vi.fn().mockImplementation(async (row) => ({
      ...mkBid({ id: "proxy-tie", amount: row.amount }),
      ...row,
    }));
    const bids = {
      listBidderCeilingStates: vi.fn().mockResolvedValue([
        {
          bidderId: "bidder-late",
          buyerLegalEntityId: "le-late",
          ceiling: "400.00",
          autoBidStepAmount: "10.00",
          ceilingSetAt: later,
        },
        {
          bidderId: "bidder-early",
          buyerLegalEntityId: "le-early",
          ceiling: "400.00",
          autoBidStepAmount: "10.00",
          ceilingSetAt: earlier,
        },
      ]),
      create,
    } as unknown as IBidRepository;

    const resolver = new ProxyAutoBidResolver(null, {} as INotificationSender, null);
    await resolver.resolve(bids, "lot-1", mkLot(), mkBid({ amount: "120.00" }), {} as Database, []);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ placedByUserId: "bidder-early", amount: "400.00" }),
    );
  });

  it("clears proxy for anti-shilling violators", async () => {
    const guard: IAntiShillingGuard = {
      violatesAntiShilling: vi.fn().mockResolvedValue(true),
      bidderSharesSellerLegalEntity: vi.fn().mockResolvedValue(false),
    };
    const clearProxyAutoBidForBidderOnLot = vi.fn().mockResolvedValue(1);
    const notifyProxyCancelled = vi.fn().mockResolvedValue(undefined);
    const bids = {
      listBidderCeilingStates: vi.fn().mockResolvedValue([
        {
          bidderId: "shill",
          buyerLegalEntityId: "le-shill",
          ceiling: "900.00",
          autoBidStepAmount: "10.00",
          ceilingSetAt: new Date(),
        },
      ]),
      bidderHasProxyMaxOnLot: vi.fn().mockResolvedValue(true),
      clearProxyAutoBidForBidderOnLot,
      create: vi.fn(),
    } as unknown as IBidRepository;

    const resolver = new ProxyAutoBidResolver(
      guard,
      { notifyProxyCancelled } as unknown as INotificationSender,
      null,
    );
    const pending: import("./proxy-auto-bid.resolver.js").ProxyCancelNotification[] = [];
    await resolver.cancelViolatingProxyBids("lot-1", mkLot(), bids, {} as Database, pending);
    await resolver.flushPendingProxyCancels(pending);
    expect(clearProxyAutoBidForBidderOnLot).toHaveBeenCalledWith("lot-1", "shill");
    expect(notifyProxyCancelled).toHaveBeenCalledWith("lot-1", "shill", "anti_shilling_violation");
  });

  it("cancels standing proxies that lost email or KYC eligibility when revalidation runs", async () => {
    const clearProxyAutoBidForBidderOnLot = vi.fn().mockResolvedValue(1);
    const bids = {
      listBidderCeilingStates: vi.fn().mockResolvedValue([
        {
          bidderId: "lost-kyc",
          buyerLegalEntityId: "le-1",
          ceiling: "400.00",
          autoBidStepAmount: "10.00",
          ceilingSetAt: new Date(),
        },
      ]),
      bidderHasProxyMaxOnLot: vi.fn().mockResolvedValue(true),
      clearProxyAutoBidForBidderOnLot,
    } as unknown as IBidRepository;
    const standingBidValidator: IStandingBidEligibilityValidator = {
      validate: vi
        .fn()
        .mockResolvedValue(
          err(new BidError("Identity verification required", 403, "kyc_required")),
        ),
    };
    const resolver = new ProxyAutoBidResolver(
      null,
      {} as INotificationSender,
      null,
      standingBidValidator,
    );
    const pending: import("./proxy-auto-bid.resolver.js").ProxyCancelNotification[] = [];

    await resolver.cancelViolatingProxyBids("lot-1", mkLot(), bids, {} as Database, pending);

    expect(clearProxyAutoBidForBidderOnLot).toHaveBeenCalledWith("lot-1", "lost-kyc");
    expect(pending).toContainEqual({
      lotId: "lot-1",
      bidderUserId: "lost-kyc",
      reason: "kyc_required",
    });
  });

  it("aborts without cancelling standing proxies when eligibility revalidation is transient", async () => {
    const clearProxyAutoBidForBidderOnLot = vi.fn().mockResolvedValue(1);
    const bids = {
      listBidderCeilingStates: vi.fn().mockResolvedValue([
        {
          bidderId: "still-eligible",
          buyerLegalEntityId: "le-1",
          ceiling: "400.00",
          autoBidStepAmount: "10.00",
          ceilingSetAt: new Date(),
        },
      ]),
      bidderHasProxyMaxOnLot: vi.fn().mockResolvedValue(true),
      clearProxyAutoBidForBidderOnLot,
    } as unknown as IBidRepository;
    const standingBidValidator: IStandingBidEligibilityValidator = {
      validate: vi
        .fn()
        .mockResolvedValue(
          err(
            new BidError(
              "Standing bid eligibility could not be revalidated",
              503,
              "standing_bid_revalidation_failed",
            ),
          ),
        ),
    };
    const resolver = new ProxyAutoBidResolver(
      null,
      {} as INotificationSender,
      null,
      standingBidValidator,
    );
    const pending: import("./proxy-auto-bid.resolver.js").ProxyCancelNotification[] = [];

    await expect(
      resolver.cancelViolatingProxyBids("lot-1", mkLot(), bids, {} as Database, pending),
    ).rejects.toMatchObject({
      code: "standing_bid_revalidation_failed",
      status: 503,
    });
    expect(clearProxyAutoBidForBidderOnLot).not.toHaveBeenCalled();
    expect(pending).toEqual([]);
  });

  it.each([
    "entity_not_authorised_to_bid",
    "membership_required",
    "buyer_agent_authorisation_required",
  ])(
    "cancels a standing ceiling with %s without aborting proxy settlement",
    async (failureCode) => {
      const clearProxyAutoBidForBidderOnLot = vi.fn().mockResolvedValue(1);
      const create = vi.fn().mockImplementation(async (row) => ({
        ...mkBid({ id: "eligible-settle", amount: row.amount }),
        ...row,
      }));
      const bids = {
        listBidderCeilingStates: vi.fn().mockResolvedValue([
          {
            bidderId: "ineligible",
            buyerLegalEntityId: "le-ineligible",
            ceiling: "900.00",
            autoBidStepAmount: "10.00",
            ceilingSetAt: new Date("2026-01-01T09:00:00Z"),
          },
          {
            bidderId: "eligible",
            buyerLegalEntityId: "le-eligible",
            ceiling: "300.00",
            autoBidStepAmount: "10.00",
            ceilingSetAt: new Date("2026-01-01T10:00:00Z"),
          },
        ]),
        bidderHasProxyMaxOnLot: vi.fn().mockResolvedValue(true),
        clearProxyAutoBidForBidderOnLot,
        create,
      } as unknown as IBidRepository;
      const standingBidValidator: IStandingBidEligibilityValidator = {
        validate: vi.fn(async (_lotId, state) =>
          state.bidderId === "ineligible"
            ? err(new BidError("Standing bid no longer eligible", 403, failureCode))
            : ok(undefined),
        ),
      };
      const resolver = new ProxyAutoBidResolver(
        null,
        {} as INotificationSender,
        null,
        standingBidValidator,
      );
      const pending: import("./proxy-auto-bid.resolver.js").ProxyCancelNotification[] = [];

      await resolver.resolve(
        bids,
        "lot-1",
        mkLot(),
        mkBid({ amount: "120.00" }),
        {} as Database,
        pending,
      );

      expect(clearProxyAutoBidForBidderOnLot).toHaveBeenCalledWith("lot-1", "ineligible");
      expect(pending).toContainEqual({
        lotId: "lot-1",
        bidderUserId: "ineligible",
        reason: failureCode,
      });
      expect(create).not.toHaveBeenCalledWith(
        expect.objectContaining({ placedByUserId: "ineligible" }),
      );
    },
  );
});

describe("ProxyAutoBidResolver.resolve: proxy rules", () => {
  const early = new Date("2026-01-01T09:00:00Z");
  const mid = new Date("2026-01-01T10:05:00Z");
  const late = new Date("2026-01-01T10:10:00Z");

  const state = (bidderId: string, ceiling: string, ceilingSetAt: Date) => ({
    bidderId,
    buyerLegalEntityId: `le-${bidderId}`,
    ceiling,
    autoBidStepAmount: "10.00",
    ceilingSetAt,
  });

  const scenarios: Array<{
    name: string;
    reservePrice: string | null;
    incoming: { bidderId: string; amount: string };
    states: ReturnType<typeof state>[];
    /** The bid the resolver places, or null when the incoming bid stands. */
    expected: { bidderId: string; amount: string } | null;
  }> = [
    {
      name: "an equal plain bid does not take the lead from an earlier maximum",
      reservePrice: null,
      incoming: { bidderId: "b", amount: "200.00" },
      states: [state("a", "200.00", early), state("b", "200.00", mid)],
      expected: { bidderId: "a", amount: "200.00" },
    },
    {
      name: "an equal maximum set later does not take the lead",
      reservePrice: null,
      incoming: { bidderId: "b", amount: "120.00" },
      states: [state("a", "300.00", early), state("b", "300.00", mid)],
      expected: { bidderId: "a", amount: "300.00" },
    },
    {
      name: "a maximum raised to match a rival's counts from the raise, so the rival keeps the lead",
      reservePrice: null,
      incoming: { bidderId: "a", amount: "160.00" },
      states: [state("a", "300.00", late), state("b", "300.00", mid)],
      expected: { bidderId: "b", amount: "300.00" },
    },
    {
      name: "a higher plain bid than the earlier maximum wins at once",
      reservePrice: null,
      incoming: { bidderId: "b", amount: "210.00" },
      states: [state("a", "200.00", early), state("b", "210.00", mid)],
      expected: null,
    },
    {
      name: "a sole maximum at the reserve lifts the price to the reserve",
      reservePrice: "500.00",
      incoming: { bidderId: "a", amount: "110.00" },
      states: [state("a", "1000.00", early)],
      expected: { bidderId: "a", amount: "500.00" },
    },
    {
      name: "a leading maximum over a rival below the reserve is lifted to the reserve",
      reservePrice: "500.00",
      incoming: { bidderId: "b", amount: "400.00" },
      states: [state("a", "1000.00", early), state("b", "400.00", mid)],
      expected: { bidderId: "a", amount: "500.00" },
    },
    {
      name: "a maximum below the reserve is not lifted",
      reservePrice: "500.00",
      incoming: { bidderId: "a", amount: "110.00" },
      states: [state("a", "450.00", early)],
      expected: null,
    },
    {
      name: "a rival above the reserve is beaten by one step",
      reservePrice: "500.00",
      incoming: { bidderId: "b", amount: "600.00" },
      states: [state("a", "1000.00", early), state("b", "600.00", mid)],
      expected: { bidderId: "a", amount: "610.00" },
    },
  ];

  it.each(scenarios)("$name", async (scenario) => {
    const create = vi.fn().mockImplementation(async (row) => ({
      ...mkBid({ id: "proxy-row", isAutoBid: true }),
      ...row,
      bidderId: row.placedByUserId,
    }));
    const bids = {
      listBidderCeilingStates: vi.fn().mockResolvedValue(scenario.states),
      create,
    } as unknown as IBidRepository;
    const incoming = mkBid({
      bidderId: scenario.incoming.bidderId,
      placedByUserId: scenario.incoming.bidderId,
      amount: scenario.incoming.amount,
    });

    const resolver = new ProxyAutoBidResolver(null, {} as INotificationSender, null);
    const result = await resolver.resolve(
      bids,
      "lot-1",
      { ...mkLot(), reservePrice: scenario.reservePrice },
      incoming,
      {} as Database,
      [],
    );

    if (scenario.expected === null) {
      expect(create).not.toHaveBeenCalled();
      expect(result).toBe(incoming);
    } else {
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          placedByUserId: scenario.expected.bidderId,
          amount: scenario.expected.amount,
          isAutoBid: true,
        }),
      );
    }
  });

  it("carries the winner's original ceiling time onto its counter-bid", async () => {
    const create = vi.fn().mockImplementation(async (row) => ({ ...mkBid(), ...row }));
    const bids = {
      listBidderCeilingStates: vi
        .fn()
        .mockResolvedValue([state("a", "500.00", early), state("b", "300.00", mid)]),
      create,
    } as unknown as IBidRepository;
    const resolver = new ProxyAutoBidResolver(null, {} as INotificationSender, null);

    await resolver.resolve(bids, "lot-1", mkLot(), mkBid({ amount: "120.00" }), {} as Database, []);

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ maxAutoBidSetAt: early }));
  });

  describe("with a bid ceiling on the lot", () => {
    const early = new Date("2026-01-01T09:00:00Z");
    const late = new Date("2026-01-01T10:00:00Z");
    const CEILING = "1000.00";

    function setup(states: unknown[]) {
      const create = vi.fn().mockImplementation(async (row) => ({
        ...mkBid({ id: "proxy-capped", amount: row.amount, isAutoBid: true }),
        ...row,
      }));
      const bids = {
        listBidderCeilingStates: vi.fn().mockResolvedValue(states),
        create,
      } as unknown as IBidRepository;
      const resolver = new ProxyAutoBidResolver(null, {} as INotificationSender, null);
      return {
        create,
        resolve: (initial: Bid) =>
          resolver.resolve(bids, "lot-1", mkLot(), initial, {} as Database, [], CEILING),
      };
    }

    const state = (bidderId: string, ceiling: string, setAt: Date) => ({
      bidderId,
      buyerLegalEntityId: `le-${bidderId}`,
      ceiling,
      autoBidStepAmount: "10.00",
      ceilingSetAt: setAt,
    });

    it("never answers above the ceiling, whatever maximum the leader stored", async () => {
      // A stored a maximum of £5,000, above the £1,000 ceiling; B bids £950 by hand.
      const { create, resolve } = setup([
        state("bidder-a", "5000.00", late),
        state("bidder-b", "950.00", early),
      ]);
      const result = await resolve(mkBid({ amount: "950.00" }));
      expect(result.amount).toBe("960.00");
      expect(Number(create.mock.calls[0]?.[0].amount)).toBeLessThanOrEqual(1000);
      // The maximum on the row is the one the bidder set, so a later, higher ceiling honours it.
      expect(create.mock.calls[0]?.[0].maxAutoBidAmount).toBe("5000.00");
    });

    it("stops as if its maximum were reached: the earlier maximum keeps the lead at the ceiling", async () => {
      // Both maximums are above the ceiling, so both count as the ceiling. The earlier one leads.
      const { create, resolve } = setup([
        state("bidder-late", "9000.00", late),
        state("bidder-early", "5000.00", early),
      ]);
      const result = await resolve(
        mkBid({ placedByUserId: "bidder-late", bidderId: "bidder-late", amount: "990.00" }),
      );
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ placedByUserId: "bidder-early", amount: CEILING }),
      );
      expect(result.amount).toBe(CEILING);
    });

    it("answers as it would with no ceiling when every maximum is under it", async () => {
      const { create, resolve } = setup([
        state("bidder-a", "500.00", early),
        state("bidder-b", "300.00", late),
      ]);
      const result = await resolve(mkBid({ amount: "120.00" }));
      expect(result.amount).toBe("310.00");
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ placedByUserId: "bidder-a" }));
    });
  });
});
