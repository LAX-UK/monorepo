import { BidPrePlacementValidator } from "@auction/bidding-runtime";
import type { IBidRepository, ILotRepository } from "@auction/persistence/interfaces";
import type { IRepositoryFactory } from "@auction/persistence/interfaces";
import type { LegalEntityStatus, Lot } from "@auction/types";
import { err, ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { BidError } from "../lib/errors.js";
import { AutoBidService, type AutoBidServiceOptions } from "./auto-bid.service.js";
import type { IBidPlacer } from "./interfaces/place-bid.js";

const CAT = "c1000001-0000-4000-8000-000000000001";

function lot(overrides: Partial<Lot> = {}): Lot {
  const now = new Date();
  return {
    id: "lot-1",
    saleId: null,
    lotNumber: 1,
    sellerId: "seller-1",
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
    autoBidStepMin: "10.00",
    autoBidStepMax: "50.00",
    autoBidStepPresets: [10, 20, 50],
    dutchDecrementAmount: null,
    dutchDecrementIntervalMs: 0,
    dutchLastDecrementAt: null,
    startTime: new Date(now.getTime() - 60_000),
    endTime: new Date(now.getTime() + 60 * 60_000),
    status: "active",
    winnerId: null,
    createdAt: now,
    updatedAt: now,
    marketingDetails: {},
    ...overrides,
  };
}

function repos(overrides: {
  lot?: Partial<ILotRepository>;
  bid?: Partial<IBidRepository>;
}): IRepositoryFactory {
  const lotRepo = {
    findById: vi.fn().mockResolvedValue(lot()),
    findByIdForUpdate: vi.fn(),
    create: vi.fn(),
    list: vi.fn(),
    countMatching: vi.fn(),
    sumEndedHammer: vi.fn(),
    update: vi.fn(),
    updateCurrentPrice: vi.fn(),
    setWinner: vi.fn(),
    ...overrides.lot,
  } as unknown as ILotRepository;
  const bidRepo: IBidRepository = {
    create: vi.fn(),
    findByInternalPlacementKey: vi.fn().mockResolvedValue(null),
    findHighestForLot: vi.fn(),
    listForLotSettlement: vi.fn(),
    findEligibleBidsForLotClose: vi.fn(),
    listForLot: vi.fn(),
    countForLot: vi.fn().mockResolvedValue(0),
    listForBidder: vi.fn(),
    listForBidderOnLots: vi.fn(),
    listForBuyerAccount: vi.fn(),
    findWinningBid: vi.fn().mockResolvedValue(null),
    listDistinctBidderIds: vi.fn(),
    listDistinctBidderAccounts: vi.fn().mockResolvedValue([]),
    markWinningBid: vi.fn(),
    clearWinningBid: vi.fn(),
    aggregateBidderCeilings: vi.fn(),
    listBidderCeilingStates: vi.fn(),
    updateProxySettingsForBidderOnLot: vi.fn(),
    findProxySettingsForBidderOnLot: vi.fn(),
    bidderHasProxyMaxOnLot: vi.fn(),
    clearProxyAutoBidForBidderOnLot: vi.fn(),
    listActiveProxyBidPairsForBuyerEntity: vi.fn(),
    listActiveProxyBidPairsForMemberOnEntity: vi.fn(),
    ...overrides.bid,
  };
  return {
    root: { lot: lotRepo, bid: bidRepo },
    forConnection: () => ({ lot: lotRepo, bid: bidRepo }),
    runInTransaction: async (
      fn: (repos: { lot: ILotRepository; bid: IBidRepository }, tx: unknown) => unknown,
    ) => fn({ lot: lotRepo, bid: bidRepo }, {}),
  } as unknown as IRepositoryFactory;
}

describe("AutoBidService", () => {
  it("returns null when user has no proxy settings", async () => {
    const service = new AutoBidService({
      repos: repos({ bid: { findProxySettingsForBidderOnLot: vi.fn().mockResolvedValue(null) } }),
      bidPlacer: { placeBid: vi.fn() },
      prePlacement: null,
    });
    const result = await service.getAutoBid({ lotId: "lot-1", placedByUserId: "u1" });
    expect(result.isOk()).toBe(true);
    expect(result._unsafeUnwrap()).toBeNull();
  });

  it("rejects invalid step against lot presets", async () => {
    const service = new AutoBidService({
      repos: repos({}),
      bidPlacer: { placeBid: vi.fn() },
      prePlacement: null,
    });
    const result = await service.setAutoBid({
      lotId: "lot-1",
      placedByUserId: "u1",
      buyerLegalEntityId: "u1",
      maxAutoBidAmount: 200,
      autoBidStepAmount: 15,
    });
    expect(result.isErr()).toBe(true);
    expect(result._unsafeUnwrapErr().code).toBe("auto_bid_step_invalid");
  });

  it("updates proxy settings when user is already winning", async () => {
    const updateProxy = vi.fn().mockResolvedValue(undefined);
    const findWinningBid = vi
      .fn()
      .mockResolvedValueOnce({
        id: "b1",
        placedByUserId: "u1",
        bidderId: "u1",
        buyerLegalEntityId: "u1",
        amount: "110.00",
      })
      .mockResolvedValueOnce({
        id: "b1",
        placedByUserId: "u1",
        bidderId: "u1",
        buyerLegalEntityId: "u1",
        amount: "110.00",
      });
    const service = new AutoBidService({
      repos: repos({
        lot: { findByIdForUpdate: vi.fn().mockResolvedValue(lot()) },
        bid: {
          findWinningBid,
          updateProxySettingsForBidderOnLot: updateProxy,
        },
      }),
      bidPlacer: { placeBid: vi.fn() },
      prePlacement: { validate: vi.fn().mockResolvedValue(ok(undefined)) },
    });
    const result = await service.setAutoBid({
      lotId: "lot-1",
      placedByUserId: "u1",
      buyerLegalEntityId: "u1",
      maxAutoBidAmount: 300,
      autoBidStepAmount: 20,
    });
    expect(result.isOk()).toBe(true);
    expect(updateProxy).toHaveBeenCalledWith("lot-1", "u1", {
      maxAutoBidAmount: "300.00",
      autoBidStepAmount: "20.00",
    });
  });

  it("places opening bid when stale winner check shows user was outbid", async () => {
    const updateProxy = vi.fn();
    const placeBidWithIdempotency = vi.fn().mockResolvedValue({
      type: "ok",
      body: {
        data: {
          id: "b2",
          lotId: "lot-1",
          amount: "110.00",
          placedByUserId: "u1",
          isWinning: true,
          isAutoBid: true,
          maxAutoBidAmount: "200.00",
          autoBidStepAmount: "10.00",
          createdAt: new Date(),
        },
      },
    });
    const findWinningBid = vi
      .fn()
      .mockResolvedValueOnce({
        id: "b1",
        placedByUserId: "u1",
        bidderId: "u1",
        amount: "110.00",
      })
      .mockResolvedValueOnce({
        id: "b9",
        placedByUserId: "other",
        bidderId: "other",
        amount: "120.00",
      });
    const service = new AutoBidService({
      repos: repos({
        lot: { findByIdForUpdate: vi.fn().mockResolvedValue(lot()) },
        bid: {
          findWinningBid,
          updateProxySettingsForBidderOnLot: updateProxy,
        },
      }),
      bidPlacer: { placeBid: vi.fn() },
      bidPlacerWithIdempotency: {
        placeBid: vi.fn(),
        placeBidWithIdempotency,
      },
      prePlacement: { validate: vi.fn().mockResolvedValue(ok(undefined)) },
    });
    const result = await service.setAutoBid({
      lotId: "lot-1",
      placedByUserId: "u1",
      buyerLegalEntityId: "u1",
      maxAutoBidAmount: 200,
      autoBidStepAmount: 10,
    });
    expect(result.isOk()).toBe(true);
    expect(updateProxy).not.toHaveBeenCalled();
    expect(placeBidWithIdempotency).toHaveBeenCalled();
  });

  it("places opening bid when user is not winning", async () => {
    const placeBid = vi.fn().mockResolvedValue(
      ok({
        id: "b2",
        lotId: "lot-1",
        amount: "110.00",
        bidderId: "u1",
        placedByUserId: "u1",
        isWinning: true,
        isAutoBid: true,
        maxAutoBidAmount: "200.00",
        autoBidStepAmount: "10.00",
        createdAt: new Date(),
      }),
    );
    const service = new AutoBidService({
      repos: repos({}),
      bidPlacer: { placeBid } as IBidPlacer,
      prePlacement: { validate: vi.fn().mockResolvedValue(ok(undefined)) },
    });
    const result = await service.setAutoBid({
      lotId: "lot-1",
      placedByUserId: "u1",
      buyerLegalEntityId: "u1",
      maxAutoBidAmount: 200,
      autoBidStepAmount: 10,
    });
    expect(result.isOk()).toBe(true);
    expect(placeBid).toHaveBeenCalledWith(
      expect.objectContaining({
        lotId: "lot-1",
        amount: 110,
        maxAutoBidAmount: 200,
        autoBidStepAmount: 10,
      }),
    );
  });

  it("clearAutoBid clears proxy rows", async () => {
    const clear = vi.fn().mockResolvedValue(1);
    const notifyProxyCancelled = vi.fn().mockResolvedValue(undefined);
    const service = new AutoBidService({
      repos: repos({ bid: { clearProxyAutoBidForBidderOnLot: clear } }),
      bidPlacer: { placeBid: vi.fn() },
      prePlacement: null,
      notifications: { notifyProxyCancelled } as never,
    });
    const result = await service.clearAutoBid({ lotId: "lot-1", placedByUserId: "u1" });
    expect(result.isOk()).toBe(true);
    expect(clear).toHaveBeenCalledWith("lot-1", "u1");
    expect(notifyProxyCancelled).toHaveBeenCalledWith("lot-1", "u1", "user_cleared");
  });

  describe("raising a maximum while leading", () => {
    const leading = (buyerLegalEntityId: string) => ({
      id: "b1",
      placedByUserId: "u1",
      bidderId: "u1",
      buyerLegalEntityId,
      amount: "110.00",
    });
    const raise = (service: AutoBidService) =>
      service.setAutoBid({
        lotId: "lot-1",
        placedByUserId: "u1",
        buyerLegalEntityId: "org-a",
        maxAutoBidAmount: 300,
        autoBidStepAmount: 20,
      });
    const build = (opts: {
      winning: unknown;
      limitGuard?: { assertInTransaction: ReturnType<typeof vi.fn> };
      placeBid?: ReturnType<typeof vi.fn>;
      update?: ReturnType<typeof vi.fn>;
      prePlacement?: AutoBidServiceOptions["prePlacement"];
      lot?: Lot;
    }) =>
      new AutoBidService({
        repos: repos({
          lot: {
            findById: vi.fn().mockResolvedValue(opts.lot ?? lot()),
            findByIdForUpdate: vi.fn().mockResolvedValue(opts.lot ?? lot()),
          },
          bid: {
            findWinningBid: vi.fn().mockResolvedValue(opts.winning),
            updateProxySettingsForBidderOnLot: opts.update ?? vi.fn(),
          },
        }),
        bidPlacer: { placeBid: opts.placeBid ?? vi.fn().mockResolvedValue(ok({ id: "new" })) },
        prePlacement: opts.prePlacement ?? null,
        limitGuard: opts.limitGuard ?? null,
      });

    /** The validator a new bid runs, with an organisation in the given state. */
    const prePlacementFor = (status: LegalEntityStatus) => {
      const findById = vi.fn().mockResolvedValue({ id: "org-a", status });
      return {
        findById,
        validator: new BidPrePlacementValidator(null, { findById } as never, null),
      };
    };

    it("runs the checks a new bid runs, for the organisation it leads for", async () => {
      const validate = vi.fn().mockResolvedValue(ok(undefined));
      const update = vi.fn();
      const result = await raise(
        build({ winning: leading("org-a"), prePlacement: { validate }, update }),
      );
      expect(result.isOk()).toBe(true);
      expect(validate).toHaveBeenCalledWith(
        expect.objectContaining({
          placedByUserId: "u1",
          buyerLegalEntityId: "org-a",
          lotId: "lot-1",
          maxAutoBidAmount: 300,
          autoBidStepAmount: 20,
          placement: { placedVia: "web" },
        }),
      );
      expect(update).toHaveBeenCalled();
    });

    it("refuses a settings-only raise, and saves nothing, when the organisation may not bid", async () => {
      const { validator, findById } = prePlacementFor("archived");
      const update = vi.fn();
      const assertInTransaction = vi.fn();
      const result = await raise(
        build({
          winning: leading("org-a"),
          prePlacement: validator,
          limitGuard: { assertInTransaction },
          update,
        }),
      );
      expect(findById).toHaveBeenCalledWith("org-a");
      expect(result.isErr()).toBe(true);
      expect(result._unsafeUnwrapErr()).toMatchObject({
        status: 403,
        code: "entity_not_authorised_to_bid",
      });
      expect(update).not.toHaveBeenCalled();
      expect(assertInTransaction).not.toHaveBeenCalled();
    });

    it("refuses a raise that would lift the price to the reserve, and places nothing, when the organisation may not bid", async () => {
      const { validator } = prePlacementFor("archived");
      const placeBid = vi.fn();
      const update = vi.fn();
      const result = await raise(
        build({
          winning: leading("org-a"),
          lot: lot({ reservePrice: "250.00" }),
          prePlacement: validator,
          placeBid,
          update,
        }),
      );
      expect(result.isErr()).toBe(true);
      expect(result._unsafeUnwrapErr().code).toBe("entity_not_authorised_to_bid");
      expect(placeBid).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    });

    it("refuses and saves nothing when a bidding gate refuses (limits, registration, identity)", async () => {
      const update = vi.fn();
      const validate = vi
        .fn()
        .mockResolvedValue(err(new BidError("over the limit", 403, "organisation_limit")));
      const result = await raise(
        build({ winning: leading("org-a"), prePlacement: { validate }, update }),
      );
      expect(result._unsafeUnwrapErr().code).toBe("organisation_limit");
      expect(update).not.toHaveBeenCalled();
    });

    it("still saves the raise for an organisation in good standing", async () => {
      const { validator } = prePlacementFor("approved");
      const update = vi.fn();
      const result = await raise(
        build({ winning: leading("org-a"), prePlacement: validator, update }),
      );
      expect(result.isOk()).toBe(true);
      expect(update).toHaveBeenCalledWith("lot-1", "u1", {
        maxAutoBidAmount: "300.00",
        autoBidStepAmount: "20.00",
      });
    });

    it("runs the locked limit check with the new ceiling before saving", async () => {
      const order: string[] = [];
      const assertInTransaction = vi.fn(async () => {
        order.push("limit");
      });
      const update = vi.fn(async () => {
        order.push("update");
      });
      const result = await raise(
        build({ winning: leading("org-a"), limitGuard: { assertInTransaction }, update }),
      );
      expect(result.isOk()).toBe(true);
      expect(assertInTransaction).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          buyerLegalEntityId: "org-a",
          lotId: "lot-1",
          maxAutoBidAmount: 300,
        }),
      );
      expect(order).toEqual(["limit", "update"]);
    });

    it("refuses and saves nothing when the limit check refuses", async () => {
      const update = vi.fn();
      const assertInTransaction = vi
        .fn()
        .mockRejectedValue(new BidError("over the limit", 403, "organisation_limit"));
      const result = await raise(
        build({ winning: leading("org-a"), limitGuard: { assertInTransaction }, update }),
      );
      expect(result.isErr()).toBe(true);
      expect(result._unsafeUnwrapErr().code).toBe("organisation_limit");
      expect(update).not.toHaveBeenCalled();
    });

    it("refuses when the member already leads the lot for another organisation", async () => {
      const update = vi.fn();
      const placeBid = vi.fn();
      const result = await raise(build({ winning: leading("org-b"), update, placeBid }));
      expect(result.isErr()).toBe(true);
      expect(result._unsafeUnwrapErr()).toMatchObject({
        status: 400,
        code: "leading_for_other_account",
        message: "You already lead this lot for another account.",
      });
      expect(update).not.toHaveBeenCalled();
      expect(placeBid).not.toHaveBeenCalled();
    });
  });

  it("clearAutoBid takes the lot lock before clearing", async () => {
    const order: string[] = [];
    const service = new AutoBidService({
      repos: repos({
        lot: {
          findByIdForUpdate: vi.fn(async () => {
            order.push("lock");
            return lot();
          }),
        },
        bid: {
          clearProxyAutoBidForBidderOnLot: vi.fn(async () => {
            order.push("clear");
            return 0;
          }),
        },
      }),
      bidPlacer: { placeBid: vi.fn() },
      prePlacement: null,
    });
    await service.clearAutoBid({ lotId: "lot-1", placedByUserId: "u1" });
    expect(order).toEqual(["lock", "clear"]);
  });

  it("rejects when lot auto-bid disabled", async () => {
    const service = new AutoBidService({
      repos: repos({
        lot: { findById: vi.fn().mockResolvedValue(lot({ autoBidEnabled: false })) },
      }),
      bidPlacer: { placeBid: vi.fn() },
      prePlacement: null,
    });
    const result = await service.setAutoBid({
      lotId: "lot-1",
      placedByUserId: "u1",
      buyerLegalEntityId: "u1",
      maxAutoBidAmount: 200,
      autoBidStepAmount: 10,
    });
    expect(result.isErr()).toBe(true);
    expect(result._unsafeUnwrapErr().code).toBe("auto_bid_disabled");
  });

  it("accepts max auto-bid exactly equal to next minimum bid", async () => {
    const placeBid = vi.fn().mockResolvedValue(
      ok({
        id: "b2",
        lotId: "lot-1",
        amount: "110.00",
        bidderId: "u1",
        placedByUserId: "u1",
        isWinning: true,
        isAutoBid: true,
        maxAutoBidAmount: "110.00",
        autoBidStepAmount: "10.00",
        createdAt: new Date(),
      }),
    );
    const service = new AutoBidService({
      repos: repos({}),
      bidPlacer: { placeBid } as IBidPlacer,
      prePlacement: { validate: vi.fn().mockResolvedValue(ok(undefined)) },
    });
    const result = await service.setAutoBid({
      lotId: "lot-1",
      placedByUserId: "u1",
      buyerLegalEntityId: "u1",
      maxAutoBidAmount: 110,
      autoBidStepAmount: 10,
    });
    expect(result.isOk()).toBe(true);
    expect(placeBid).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 110,
        maxAutoBidAmount: 110,
      }),
    );
  });

  it("rejects max auto-bid one cent below next minimum bid", async () => {
    const placeBid = vi.fn();
    const service = new AutoBidService({
      repos: repos({}),
      bidPlacer: { placeBid } as IBidPlacer,
      prePlacement: null,
    });
    const result = await service.setAutoBid({
      lotId: "lot-1",
      placedByUserId: "u1",
      buyerLegalEntityId: "u1",
      maxAutoBidAmount: 109.99,
      autoBidStepAmount: 10,
    });
    expect(result.isErr()).toBe(true);
    expect(result._unsafeUnwrapErr().message).toContain("110.00");
    expect(placeBid).not.toHaveBeenCalled();
  });
});

describe("AutoBidService amount guard", () => {
  const leading = {
    id: "b1",
    placedByUserId: "u1",
    bidderId: "u1",
    buyerLegalEntityId: "org-a",
    amount: "110.00",
  };
  const maximum = {
    lotId: "lot-1",
    placedByUserId: "u1",
    buyerLegalEntityId: "org-a",
    maxAutoBidAmount: 56_000,
    autoBidStepAmount: 20,
  };

  function build(
    opts: {
      winning?: unknown;
      amountGuard?: AutoBidServiceOptions["amountGuard"];
      limitGuard?: AutoBidServiceOptions["limitGuard"];
      update?: ReturnType<typeof vi.fn>;
      validate?: ReturnType<typeof vi.fn>;
      placeBid?: ReturnType<typeof vi.fn>;
    } = {},
  ) {
    return new AutoBidService({
      repos: repos({
        lot: {
          findById: vi.fn().mockResolvedValue(lot()),
          findByIdForUpdate: vi.fn().mockResolvedValue(lot()),
        },
        bid: {
          findWinningBid: vi.fn().mockResolvedValue(opts.winning ?? null),
          updateProxySettingsForBidderOnLot: opts.update ?? vi.fn(),
        },
      }),
      bidPlacer: { placeBid: opts.placeBid ?? vi.fn().mockResolvedValue(ok({ id: "new" })) },
      prePlacement: { validate: opts.validate ?? vi.fn().mockResolvedValue(ok(undefined)) },
      amountGuard: opts.amountGuard ?? null,
      limitGuard: opts.limitGuard ?? null,
    });
  }

  it("names the auto-bid channel and passes the token to the early check", async () => {
    const validate = vi.fn().mockResolvedValue(ok(undefined));
    await build({ validate, winning: leading }).setAutoBid({
      ...maximum,
      largeBidConfirmation: "tok",
    });
    expect(validate).toHaveBeenCalledWith(
      expect.objectContaining({ amountChannel: "auto_bid", largeBidConfirmation: "tok" }),
    );
  });

  it("passes the channel and the token to the bid it places", async () => {
    const placeBid = vi.fn().mockResolvedValue(ok({ id: "new" }));
    await build({ placeBid }).setAutoBid({ ...maximum, largeBidConfirmation: "tok" });
    expect(placeBid).toHaveBeenCalledWith(
      expect.objectContaining({
        maxAutoBidAmount: 56_000,
        amountChannel: "auto_bid",
        largeBidConfirmation: "tok",
      }),
    );
  });

  it("sends no token when the request carries none", async () => {
    const placeBid = vi.fn().mockResolvedValue(ok({ id: "new" }));
    await build({ placeBid }).setAutoBid(maximum);
    expect(placeBid.mock.calls[0]?.[0]).not.toHaveProperty("largeBidConfirmation");
  });

  describe("a maximum saved without a new bid", () => {
    const guard = (calls: string[], overrides: Record<string, unknown> = {}) => ({
      assertBeforeTransaction: vi.fn(),
      assessInTransaction: vi.fn(async () => {
        calls.push("ceiling");
        return { ceiling: "1000000.00", cappedMaximum: undefined, plan: {} } as never;
      }),
      confirmInTransaction: vi.fn(async () => {
        calls.push("confirm");
        return true;
      }),
      recordCommitted: vi.fn(),
      ...overrides,
    });

    it("checks the ceiling, then the limits, then the confirmation, before it saves", async () => {
      const calls: string[] = [];
      const update = vi.fn(async () => {
        calls.push("save");
      });
      const amountGuard = guard(calls);
      const limitGuard = {
        assertInTransaction: vi.fn(async () => {
          calls.push("limits");
        }),
      };
      const result = await build({ winning: leading, amountGuard, limitGuard, update }).setAutoBid({
        ...maximum,
        largeBidConfirmation: "tok",
      });
      expect(result.isOk()).toBe(true);
      expect(calls).toEqual(["ceiling", "limits", "confirm", "save"]);
      expect(amountGuard.assessInTransaction).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          placedByUserId: "u1",
          buyerLegalEntityId: "org-a",
          maxAutoBidAmount: 56_000,
          amountChannel: "auto_bid",
          largeBidConfirmation: "tok",
        }),
        expect.objectContaining({ id: "lot-1" }),
      );
    });

    it("saves nothing when the maximum is above the ceiling", async () => {
      const update = vi.fn();
      const amountGuard = guard([], {
        assessInTransaction: vi
          .fn()
          .mockRejectedValue(new BidError("above", 400, "bid_above_ceiling")),
      });
      const result = await build({ winning: leading, amountGuard, update }).setAutoBid(maximum);
      expect(result._unsafeUnwrapErr().code).toBe("bid_above_ceiling");
      expect(update).not.toHaveBeenCalled();
    });

    it("saves nothing when a large maximum is not confirmed", async () => {
      const update = vi.fn();
      const amountGuard = guard([], {
        confirmInTransaction: vi
          .fn()
          .mockRejectedValue(new BidError("confirm", 409, "large_bid_confirmation_required")),
      });
      const result = await build({ winning: leading, amountGuard, update }).setAutoBid(maximum);
      expect(result._unsafeUnwrapErr().code).toBe("large_bid_confirmation_required");
      expect(update).not.toHaveBeenCalled();
    });
  });
});
