import type { IBidRepository, ILotRepository } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { mockDomainEventSink } from "../../test/domain-event-sink-mock.js";
import {
  baseLot,
  bid,
  createFactory,
  createTimedRunnerStack,
} from "./lot-lifecycle.test-helpers.js";

describe("TimedLotTransitionRunner", () => {
  it("does not set winner when reserve is not met", async () => {
    const lot = baseLot({
      reservePrice: "1000.00",
      currentPrice: "500.00",
    });

    const lots: ILotRepository = {
      findScheduledToActivate: vi.fn().mockResolvedValue([]),
      findActivePastEnd: vi.fn().mockResolvedValue([lot]),
      findActiveByEndTimeBetween: vi.fn().mockResolvedValue([]),
      findByIdForUpdate: vi.fn().mockResolvedValue(lot),
      updateStatus: vi.fn(),
      setWinner: vi.fn(),
      findActiveDutchLots: vi.fn().mockResolvedValue([]),
      setDutchLastDecrementAt: vi.fn(),
      updateDutchCurrentPrice: vi.fn(),
      updateDutchCurrentPriceIfMatch: vi.fn().mockResolvedValue(true),
      voidLotAntiShillingClose: vi.fn(),
    } as unknown as ILotRepository;

    const bids: IBidRepository = {
      listForLotSettlement: vi.fn().mockResolvedValue([bid({ amount: "500.00" })]),
      findEligibleBidsForLotClose: vi.fn(),
      listDistinctBidderIds: vi.fn().mockResolvedValue(["u1"]),
      listDistinctBidderAccounts: vi
        .fn()
        .mockResolvedValue(["u1"].map((userId) => ({ userId, legalEntityId: null }))),
    } as unknown as IBidRepository;

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, bids),
    });
    await timedRunner.runTransitions(new Date());

    expect(lots.setWinner).not.toHaveBeenCalled();
    expect(lots.updateStatus).toHaveBeenCalledWith("a1", "ended");
  });

  it("sets winner when reserve is met", async () => {
    const lot = baseLot({
      reservePrice: "400.00",
      currentPrice: "500.00",
    });

    const lots: ILotRepository = {
      findScheduledToActivate: vi.fn().mockResolvedValue([]),
      findActivePastEnd: vi.fn().mockResolvedValue([lot]),
      findActiveByEndTimeBetween: vi.fn().mockResolvedValue([]),
      findByIdForUpdate: vi.fn().mockResolvedValue(lot),
      updateStatus: vi.fn(),
      setWinner: vi.fn(),
      findActiveDutchLots: vi.fn().mockResolvedValue([]),
      setDutchLastDecrementAt: vi.fn(),
      updateDutchCurrentPrice: vi.fn(),
      updateDutchCurrentPriceIfMatch: vi.fn().mockResolvedValue(true),
      voidLotAntiShillingClose: vi.fn(),
    } as unknown as ILotRepository;

    const bids: IBidRepository = {
      listForLotSettlement: vi
        .fn()
        .mockResolvedValue([bid({ amount: "500.00", bidderId: "winner" })]),
      findEligibleBidsForLotClose: vi.fn(),
      listDistinctBidderIds: vi.fn().mockResolvedValue(["winner"]),
      listDistinctBidderAccounts: vi
        .fn()
        .mockResolvedValue(["winner"].map((userId) => ({ userId, legalEntityId: null }))),
    } as unknown as IBidRepository;

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, bids),
    });
    await timedRunner.runTransitions(new Date());

    expect(lots.setWinner).toHaveBeenCalledWith("a1", "winner", "winner-entity");
    expect(lots.updateStatus).toHaveBeenCalledWith("a1", "ended");
  });

  it("voids lot when anti-shilling blocks every eligible bid at close", async () => {
    const lotRow = baseLot({ reservePrice: "100.00" });
    const lots: ILotRepository = {
      findScheduledToActivate: vi.fn().mockResolvedValue([]),
      findActivePastEnd: vi.fn().mockResolvedValue([lotRow]),
      findActiveByEndTimeBetween: vi.fn().mockResolvedValue([]),
      findByIdForUpdate: vi.fn().mockResolvedValue(lotRow),
      updateStatus: vi.fn(),
      setWinner: vi.fn(),
      findActiveDutchLots: vi.fn().mockResolvedValue([]),
      setDutchLastDecrementAt: vi.fn(),
      updateDutchCurrentPrice: vi.fn(),
      updateDutchCurrentPriceIfMatch: vi.fn().mockResolvedValue(true),
      voidLotAntiShillingClose: vi.fn(),
    } as unknown as ILotRepository;

    const findEligible = vi.fn().mockResolvedValue([]);
    const bids: IBidRepository = {
      listForLotSettlement: vi
        .fn()
        .mockResolvedValue([
          bid({ amount: "500.00", bidderId: "u1" }),
          bid({ amount: "400.00", bidderId: "u2" }),
        ]),
      findEligibleBidsForLotClose: findEligible,
      listDistinctBidderIds: vi.fn().mockResolvedValue(["u1", "u2"]),
      listDistinctBidderAccounts: vi
        .fn()
        .mockResolvedValue(["u1", "u2"].map((userId) => ({ userId, legalEntityId: null }))),
    } as unknown as IBidRepository;

    const guard = {
      bidderSharesSellerLegalEntity: vi.fn().mockResolvedValue(false),
      violatesAntiShilling: vi.fn().mockResolvedValue(true),
    };

    const publish = vi.fn().mockResolvedValue(undefined);
    const publisher = mockDomainEventSink(publish);

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, bids),
      antiShillingGuard: guard,
      domainEventSink: publisher,
    });
    await timedRunner.runTransitions(new Date());

    expect(lots.voidLotAntiShillingClose).toHaveBeenCalledWith("a1");
    expect(lots.setWinner).not.toHaveBeenCalled();
    expect(lots.updateStatus).not.toHaveBeenCalled();
    expect(findEligible).toHaveBeenCalledTimes(1);
    expect(findEligible).toHaveBeenCalledWith("a1", {
      sellerLegalEntityId: "se-1",
      reservePrice: "100.00",
      sort: "english",
    });
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "lot.voided",
        payload: expect.objectContaining({ reason: "no_valid_winner" }),
      }),
    );
  });

  it("selects first SQL-eligible bid in one query when higher bids violate anti-shilling", async () => {
    const lotRow = baseLot({ reservePrice: "100.00" });
    const lots: ILotRepository = {
      findScheduledToActivate: vi.fn().mockResolvedValue([]),
      findActivePastEnd: vi.fn().mockResolvedValue([lotRow]),
      findActiveByEndTimeBetween: vi.fn().mockResolvedValue([]),
      findByIdForUpdate: vi.fn().mockResolvedValue(lotRow),
      updateStatus: vi.fn(),
      setWinner: vi.fn(),
      updateCurrentPrice: vi.fn(),
      findActiveDutchLots: vi.fn().mockResolvedValue([]),
      setDutchLastDecrementAt: vi.fn(),
      updateDutchCurrentPrice: vi.fn(),
      updateDutchCurrentPriceIfMatch: vi.fn().mockResolvedValue(true),
      voidLotAntiShillingClose: vi.fn(),
    } as unknown as ILotRepository;

    const settlementBids = Array.from({ length: 10 }, (_, i) =>
      bid({
        id: `bid-${i}`,
        amount: `${1000 - i * 100}.00`,
        bidderId: `u${i}`,
        buyerLegalEntityId: `entity-u${i}`,
      }),
    );
    const winnerBid = settlementBids[3];
    if (!winnerBid) throw new Error("expected settlementBids[3]");
    const findEligible = vi.fn().mockResolvedValue([winnerBid]);
    const bids: IBidRepository = {
      listForLotSettlement: vi.fn().mockResolvedValue(settlementBids),
      findEligibleBidsForLotClose: findEligible,
      markWinningBid: vi.fn(),
      listDistinctBidderIds: vi.fn().mockResolvedValue(settlementBids.map((b) => b.bidderId)),
      listDistinctBidderAccounts: vi.fn().mockResolvedValue([]),
    } as unknown as IBidRepository;

    const guard = {
      bidderSharesSellerLegalEntity: vi.fn(),
      violatesAntiShilling: vi.fn(),
    };

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, bids),
      antiShillingGuard: guard,
    });
    await timedRunner.runTransitions(new Date());

    expect(findEligible).toHaveBeenCalledTimes(1);
    expect(lots.setWinner).toHaveBeenCalledWith(
      "a1",
      winnerBid.placedByUserId,
      winnerBid.buyerLegalEntityId,
    );
    expect(guard.violatesAntiShilling).not.toHaveBeenCalled();
  });

  it("tells the lot's open pages when a scheduled lot is made active, and still opens it if that fails", async () => {
    const lot = baseLot({ status: "scheduled", startTime: new Date(Date.now() - 1_000) });
    const lots: ILotRepository = {
      findScheduledToActivate: vi.fn().mockResolvedValue([lot]),
      findActivePastEnd: vi.fn().mockResolvedValue([]),
      findActiveByEndTimeBetween: vi.fn().mockResolvedValue([]),
      findByIdForUpdate: vi.fn().mockResolvedValue(lot),
      updateStatus: vi.fn(),
      findActiveDutchLots: vi.fn().mockResolvedValue([]),
    } as unknown as ILotRepository;
    const lotOpened = { notifyLotOpened: vi.fn().mockRejectedValue(new Error("redis down")) };
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, {}),
      lotOpened,
    });
    await timedRunner.runTransitions(new Date());

    expect(lots.updateStatus).toHaveBeenCalledWith(lot.id, "active");
    expect(lotOpened.notifyLotOpened).toHaveBeenCalledWith(lot);
    error.mockRestore();
  });

  it("says nothing when another run already made the lot active", async () => {
    const stale = baseLot({ status: "scheduled", startTime: new Date(Date.now() - 1_000) });
    const lots: ILotRepository = {
      findScheduledToActivate: vi.fn().mockResolvedValue([stale]),
      findActivePastEnd: vi.fn().mockResolvedValue([]),
      findActiveByEndTimeBetween: vi.fn().mockResolvedValue([]),
      // The lock shows the lot already active: the other run won.
      findByIdForUpdate: vi.fn().mockResolvedValue({ ...stale, status: "active" }),
      updateStatus: vi.fn(),
      findActiveDutchLots: vi.fn().mockResolvedValue([]),
    } as unknown as ILotRepository;
    const lotOpened = { notifyLotOpened: vi.fn().mockResolvedValue(undefined) };
    const onLotActivated = vi.fn().mockResolvedValue(undefined);
    const watchlist = { listUserIdsForLot: vi.fn().mockResolvedValue(["u1"]) };

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, {}),
      lotOpened,
      onLotActivated,
      watchlist: watchlist as never,
      notificationDispatcher: { dispatch: vi.fn() } as never,
    });
    await timedRunner.runTransitions(new Date());

    expect(lots.updateStatus).not.toHaveBeenCalled();
    expect(lotOpened.notifyLotOpened).not.toHaveBeenCalled();
    expect(watchlist.listUserIdsForLot).not.toHaveBeenCalled();
    expect(onLotActivated).not.toHaveBeenCalled();
  });

  it("skips timed close for a lot of a sale that only the room closes", async () => {
    const lot = baseLot({
      endTime: new Date(Date.now() - 60_000),
    });

    const lots: ILotRepository = {
      findScheduledToActivate: vi.fn().mockResolvedValue([]),
      findActivePastEnd: vi.fn().mockResolvedValue([lot]),
      findActiveByEndTimeBetween: vi.fn().mockResolvedValue([]),
      findByIdForUpdate: vi.fn(),
      updateStatus: vi.fn(),
      setWinner: vi.fn(),
      findActiveDutchLots: vi.fn().mockResolvedValue([]),
      setDutchLastDecrementAt: vi.fn(),
      updateDutchCurrentPrice: vi.fn(),
      updateDutchCurrentPriceIfMatch: vi.fn().mockResolvedValue(true),
      voidLotAntiShillingClose: vi.fn(),
    } as unknown as ILotRepository;

    const bids: IBidRepository = {
      listForLotSettlement: vi.fn(),
      findEligibleBidsForLotClose: vi.fn(),
      listDistinctBidderIds: vi.fn(),
      listDistinctBidderAccounts: vi.fn().mockResolvedValue([]),
    } as unknown as IBidRepository;

    const saleroomSessionLookup = {
      shouldSkipAntiSnipeForLot: vi.fn(),
      shouldEnforceOnBlockGateForLot: vi.fn(),
      isLotClosedByRoomOnly: vi.fn().mockResolvedValue(true),
    };

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, bids),
      saleroomSessionLookup,
    });

    await timedRunner.runTransitions(new Date());
    expect(lots.updateStatus).not.toHaveBeenCalled();
    expect(saleroomSessionLookup.isLotClosedByRoomOnly).toHaveBeenCalledWith("a1");
  });

  it("closes an online sale's lot on time when the lookup says the room does not close it", async () => {
    const lot = baseLot({ endTime: new Date(Date.now() - 60_000) });
    const lots = {
      findScheduledToActivate: vi.fn().mockResolvedValue([]),
      findActivePastEnd: vi.fn().mockResolvedValue([lot]),
      findActiveByEndTimeBetween: vi.fn().mockResolvedValue([]),
      findByIdForUpdate: vi.fn().mockResolvedValue(lot),
      updateStatus: vi.fn(),
      setWinner: vi.fn(),
      findActiveDutchLots: vi.fn().mockResolvedValue([]),
    } as unknown as ILotRepository;
    const bids = {
      listForLotSettlement: vi.fn().mockResolvedValue([]),
      listDistinctBidderIds: vi.fn().mockResolvedValue([]),
      listDistinctBidderAccounts: vi.fn().mockResolvedValue([]),
    } as unknown as IBidRepository;
    const saleroomSessionLookup = {
      shouldSkipAntiSnipeForLot: vi.fn(),
      shouldEnforceOnBlockGateForLot: vi.fn(),
      isLotClosedByRoomOnly: vi.fn().mockResolvedValue(false),
    };
    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, bids),
      saleroomSessionLookup,
    });

    await timedRunner.runTransitions(new Date());

    expect(lots.updateStatus).toHaveBeenCalledWith("a1", "ended");
  });

  it("leaves a room sale's lot open when its end job fires, and consumes the job", async () => {
    const now = new Date("2026-12-01T10:00:00Z");
    const lot = baseLot({ status: "active", endTime: new Date(now.getTime() - 1_000) });
    const lots = {
      findById: vi.fn().mockResolvedValue(lot),
      findByIdForUpdate: vi.fn().mockResolvedValue(lot),
      updateStatus: vi.fn(),
      setWinner: vi.fn(),
    } as unknown as ILotRepository;
    const saleroomSessionLookup = {
      shouldSkipAntiSnipeForLot: vi.fn(),
      shouldEnforceOnBlockGateForLot: vi.fn(),
      isLotClosedByRoomOnly: vi.fn().mockResolvedValue(true),
    };
    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, {} as unknown as IBidRepository),
      saleroomSessionLookup,
    });

    expect(await timedRunner.processEndJob("a1", now)).toEqual({});
    expect(lots.updateStatus).not.toHaveBeenCalled();
  });

  it("consumes an end job for a room lot whose end was moved later, without deferring", async () => {
    const now = new Date("2026-12-01T10:00:00Z");
    const lot = baseLot({ status: "active", endTime: new Date(now.getTime() + 120_000) });
    const lots = {
      findById: vi.fn().mockResolvedValue(lot),
      findByIdForUpdate: vi.fn().mockResolvedValue(lot),
      updateStatus: vi.fn(),
      setWinner: vi.fn(),
    } as unknown as ILotRepository;
    const saleroomSessionLookup = {
      shouldSkipAntiSnipeForLot: vi.fn(),
      shouldEnforceOnBlockGateForLot: vi.fn(),
      isLotClosedByRoomOnly: vi.fn().mockResolvedValue(true),
    };
    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, {} as unknown as IBidRepository),
      saleroomSessionLookup,
    });

    expect(await timedRunner.processEndJob("a1", now)).toEqual({});
    expect(lots.updateStatus).not.toHaveBeenCalled();
  });

  describe("processEndJob", () => {
    const stack = (lot: ReturnType<typeof baseLot> | null) => {
      const lots = {
        findById: vi.fn().mockResolvedValue(lot),
        findByIdForUpdate: vi.fn().mockResolvedValue(lot),
        updateStatus: vi.fn(),
        setWinner: vi.fn(),
      } as unknown as ILotRepository;
      const bids = {
        listForLotSettlement: vi.fn().mockResolvedValue([]),
        findEligibleBidsForLotClose: vi.fn(),
        listDistinctBidderIds: vi.fn().mockResolvedValue([]),
        listDistinctBidderAccounts: vi.fn().mockResolvedValue([]),
      } as unknown as IBidRepository;
      return { lots, ...createTimedRunnerStack({ repos: createFactory(lots, bids) }) };
    };

    it("answers the later end time, and ends nothing, when an extension moved the end", async () => {
      const now = new Date("2026-12-01T10:00:00Z");
      const laterEnd = new Date(now.getTime() + 120_000);
      const { lots, timedRunner } = stack(baseLot({ status: "active", endTime: laterEnd }));

      const outcome = await timedRunner.processEndJob("a1", now);

      expect(outcome).toEqual({ deferUntil: laterEnd });
      expect(lots.updateStatus).not.toHaveBeenCalled();
    });

    it("ends a lot whose stored end time has passed, with nothing to defer", async () => {
      const now = new Date("2026-12-01T10:00:00Z");
      const { lots, timedRunner } = stack(
        baseLot({ status: "active", endTime: new Date(now.getTime() - 1_000) }),
      );

      expect(await timedRunner.processEndJob("a1", now)).toEqual({});
      expect(lots.updateStatus).toHaveBeenCalledWith("a1", "ended");
    });

    it("leaves a lot that is gone or no longer active alone", async () => {
      const now = new Date("2026-12-01T10:00:00Z");
      expect(await stack(null).timedRunner.processEndJob("a1", now)).toEqual({});
      const ended = stack(baseLot({ status: "ended" }));
      expect(await ended.timedRunner.processEndJob("a1", now)).toEqual({});
      expect(ended.lots.updateStatus).not.toHaveBeenCalled();
    });
  });
});
