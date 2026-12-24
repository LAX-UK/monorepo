import type { IBidRepository, ILotRepository } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { INotificationOutboxService } from "../interfaces/notification-outbox.js";
import type { ILotNotificationSender } from "../interfaces/notifications.js";
import {
  baseLot,
  bid,
  createClerkOutcomeStack,
  createFactory,
  createNotificationCoordinatorStack,
  createTimedRunnerStack,
} from "./lot-lifecycle.test-helpers.js";

describe("LotLifecycleNotificationCoordinator", () => {
  it("publishes lot_ended over realtime when reserve is met on timed close", async () => {
    const winningBid = bid({ amount: "500.00", bidderId: "winner" });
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
      listForLotSettlement: vi.fn().mockResolvedValue([winningBid]),
      findEligibleBidsForLotClose: vi.fn(),
      listDistinctBidderIds: vi.fn().mockResolvedValue(["winner"]),
      listDistinctBidderAccounts: vi
        .fn()
        .mockResolvedValue(["winner"].map((userId) => ({ userId, legalEntityId: null }))),
    } as unknown as IBidRepository;

    const notifyLotEnded = vi.fn().mockResolvedValue(undefined);
    const lotNotifications: ILotNotificationSender = {
      notifyLotExtended: vi.fn(),
      notifyLotEnded,
      notifyProxyCancelled: vi.fn(),
    };

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, bids),
      lotNotifications,
    });
    await timedRunner.runTransitions(new Date());

    expect(notifyLotEnded).toHaveBeenCalledWith(lot, winningBid, {
      trigger: "timed",
      hadBids: true,
      voided: false,
    });
  });

  it("publishes lot_ended with null winning bid when reserve is not met on timed close", async () => {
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

    const notifyLotEnded = vi.fn().mockResolvedValue(undefined);
    const lotNotifications: ILotNotificationSender = {
      notifyLotExtended: vi.fn(),
      notifyLotEnded,
      notifyProxyCancelled: vi.fn(),
    };

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(lots, bids),
      lotNotifications,
    });
    await timedRunner.runTransitions(new Date());

    expect(notifyLotEnded).toHaveBeenCalledWith(lot, null, {
      trigger: "timed",
      hadBids: true,
      voided: false,
    });
  });

  it("stages lot_lost for bidders when reserve is not met at timed close", async () => {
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
      listDistinctBidderIds: vi.fn().mockResolvedValue(["u1", "u2"]),
      listDistinctBidderAccounts: vi
        .fn()
        .mockResolvedValue(["u1", "u2"].map((userId) => ({ userId, legalEntityId: null }))),
    } as unknown as IBidRepository;

    const stageDispatch = vi.fn().mockResolvedValue(undefined);
    const notificationOutbox: INotificationOutboxService = { stageDispatch };

    createNotificationCoordinatorStack({
      repos: createFactory(lots, bids),
      notificationOutbox,
    });

    const { clerkOutcomes } = createClerkOutcomeStack({
      repos: createFactory(lots, bids),
      notificationOutbox,
    });

    await clerkOutcomes.finalizeTimedLotEnding(lot, new Date());

    expect(stageDispatch).toHaveBeenCalledTimes(3);
    expect(stageDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "s1",
        idempotencyKey: "lot_ended_seller:a1:s1",
        payload: expect.objectContaining({
          type: "lot_ended_seller",
          meta: expect.objectContaining({ outcome: "unsold" }),
        }),
      }),
      expect.anything(),
    );
    expect(stageDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u1",
        idempotencyKey: "lot_lost:a1:u1",
      }),
      expect.anything(),
    );
    expect(stageDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "u2",
        idempotencyKey: "lot_lost:a1:u2",
      }),
      expect.anything(),
    );
  });

  it("tells bidders a lot did not sell when it closes with no winner, and stages no win", async () => {
    const lot = baseLot();
    const stageDispatch = vi.fn().mockResolvedValue(undefined);
    const coordinator = createNotificationCoordinatorStack({
      repos: createFactory({} as ILotRepository, {} as IBidRepository),
      notificationOutbox: { stageDispatch },
    });

    await coordinator.stageLotCloseNotificationsInTransaction({
      lot,
      winnerId: null,
      bid: {
        listDistinctBidderAccounts: vi
          .fn()
          .mockResolvedValue([{ userId: "u1", legalEntityId: null }]),
      } as unknown as IBidRepository,
      tx: {} as never,
    });

    const staged = stageDispatch.mock.calls.map(([input]) => input);
    expect(staged.some((s) => s.payload.type === "lot_won")).toBe(false);
    const bidderNotice = staged.find((s) => s.userId === "u1");
    expect(bidderNotice.idempotencyKey).toBe(`lot_lost:${lot.id}:u1`);
    expect(bidderNotice.payload.message).toBe(`The lot "${lot.title}" did not sell.`);
    expect(bidderNotice.payload.message).not.toContain("Another bidder");
  });

  it("tells the consignor the hammer price when the lot sells", async () => {
    const lot = baseLot({ reservePrice: "400.00", currentPrice: "500.00" });
    const stageDispatch = vi.fn().mockResolvedValue(undefined);
    const coordinator = createNotificationCoordinatorStack({
      repos: createFactory({} as ILotRepository, {} as IBidRepository),
      notificationOutbox: { stageDispatch },
    });

    await coordinator.stageLotCloseNotificationsInTransaction({
      lot,
      winnerId: "winner",
      bid: {
        listDistinctBidderIds: vi.fn().mockResolvedValue(["winner"]),
        listDistinctBidderAccounts: vi
          .fn()
          .mockResolvedValue(["winner"].map((userId) => ({ userId, legalEntityId: null }))),
      } as unknown as IBidRepository,
      tx: {} as never,
    });

    const sellerCall = stageDispatch.mock.calls
      .map(([input]) => input)
      .find((input) => input.payload.type === "lot_ended_seller");
    expect(sellerCall.userId).toBe("s1");
    expect(sellerCall.payload.meta).toMatchObject({ outcome: "sold", hammerPrice: "500.00" });
  });

  it("sends one notice per person of the selling account, never keyed off a person id on the lot", async () => {
    const lot = baseLot({ sellerLegalEntityId: "se-multi" });
    const stageDispatch = vi.fn().mockResolvedValue(undefined);
    const coordinator = createNotificationCoordinatorStack({
      repos: createFactory({} as ILotRepository, {} as IBidRepository),
      notificationOutbox: { stageDispatch },
      sellerNoticeRecipients: { listSellerNoticeUserIds: async () => ["owner-1", "consignor-2"] },
    });

    await coordinator.stageLotCloseNotificationsInTransaction({
      lot,
      winnerId: null,
      bid: {
        listDistinctBidderAccounts: vi.fn().mockResolvedValue([]),
      } as unknown as IBidRepository,
      tx: {} as never,
    });

    const keys = stageDispatch.mock.calls.map(([input]) => input.idempotencyKey).sort();
    expect(keys).toEqual([
      `lot_ended_seller:${lot.id}:consignor-2`,
      `lot_ended_seller:${lot.id}:owner-1`,
    ]);
  });

  it("does not stage a seller notice when the lot has no consignor", async () => {
    const lot = baseLot({ sellerLegalEntityId: undefined });
    const stageDispatch = vi.fn().mockResolvedValue(undefined);
    const coordinator = createNotificationCoordinatorStack({
      repos: createFactory({} as ILotRepository, {} as IBidRepository),
      notificationOutbox: { stageDispatch },
    });

    await coordinator.stageLotCloseNotificationsInTransaction({
      lot,
      winnerId: null,
      bid: {
        listDistinctBidderIds: vi.fn().mockResolvedValue([]),
        listDistinctBidderAccounts: vi.fn().mockResolvedValue([]),
      } as unknown as IBidRepository,
      tx: {} as never,
    });

    expect(stageDispatch).not.toHaveBeenCalled();
  });
});

describe("LotLifecycleNotificationCoordinator ending soon", () => {
  it("marks each alert with every lot alerted for the person in the run, soonest first", async () => {
    const { LotLifecycleNotificationCoordinator } = await import(
      "./lot-lifecycle-notification.coordinator.js"
    );
    const { NotificationFactory } = await import("../notification.factory.js");
    const now = new Date("2026-11-25T17:00:00.000Z");
    const lotAt = (id: string, minutes: number) =>
      baseLot({ id, title: `Lot ${id}`, endTime: new Date(now.getTime() + minutes * 60_000) });
    const dispatch = vi.fn().mockResolvedValue(undefined);
    const coordinator = new LotLifecycleNotificationCoordinator(
      {
        root: {
          lot: {
            findActiveByEndTimeBetween: vi.fn().mockResolvedValue([lotAt("b", 60), lotAt("a", 59)]),
          },
          bid: {
            listDistinctBidderAccounts: vi
              .fn()
              .mockResolvedValue([{ userId: "sam", legalEntityId: "acct" }]),
          },
        },
      } as never,
      { listUserIdsForLot: vi.fn().mockResolvedValue([]) } as never,
      {
        get: vi.fn().mockResolvedValue(null),
        set: vi.fn().mockResolvedValue(undefined),
        del: vi.fn(),
      },
      { dispatch } as never,
      new NotificationFactory(),
      null,
      null,
      null,
      {} as never,
      {} as never,
    );
    await coordinator.notifyEndingSoonBuckets(now);
    expect(dispatch).toHaveBeenCalledTimes(2);
    for (const [userId, payload] of dispatch.mock.calls) {
      expect(userId).toBe("sam");
      expect(payload.type).toBe("lot_ending_soon");
      expect(payload.meta).toMatchObject({
        closingSoon: { runLotIds: ["a", "b"], accountByLot: { a: "acct", b: "acct" } },
      });
    }
  });
});
