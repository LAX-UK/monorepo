import { ReplayUnavailableError } from "@auction/lot-lifecycle-app";
import type { ILotRepository } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { baseLot, createFactory, createTimedRunnerStack } from "./lot-lifecycle.test-helpers.js";

const NOW = new Date("2026-12-01T10:00:00Z");
const PAST = new Date(NOW.getTime() - 60_000);

function scheduledLot(id: string): Lot {
  return baseLot({ id, status: "scheduled", startTime: PAST });
}

function lotsRepo(overrides: Partial<Record<keyof ILotRepository, unknown>> = {}) {
  const byId = new Map<string, Lot>();
  const findByIdForUpdate = vi.fn(async (id: string) => byId.get(id) ?? null);
  const repo = {
    findScheduledToActivate: vi.fn().mockResolvedValue([]),
    findActivePastEnd: vi.fn().mockResolvedValue([]),
    findActiveByEndTimeBetween: vi.fn().mockResolvedValue([]),
    findActiveDutchLots: vi.fn().mockResolvedValue([]),
    findByIdForUpdate,
    updateStatus: vi.fn(),
    ...overrides,
  } as unknown as ILotRepository;
  return { repo, track: (lot: Lot) => byId.set(lot.id, lot) };
}

describe("TimedLotTransitionRunner pre-sale maximums at opening", () => {
  it("still places the maximums when both opening notices throw", async () => {
    const lot = scheduledLot("a1");
    const { repo, track } = lotsRepo({
      findScheduledToActivate: vi.fn().mockResolvedValue([lot]),
    });
    track(lot);
    const onLotActivated = vi.fn().mockResolvedValue(undefined);
    const reportFault = vi.fn();

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, {}),
      lotOpened: { notifyLotOpened: vi.fn().mockRejectedValue(new Error("redis down")) },
      watchlist: { listUserIdsForLot: vi.fn().mockRejectedValue(new Error("db down")) } as never,
      notificationDispatcher: { dispatch: vi.fn() } as never,
      onLotActivated,
      runnerOptions: { reportFault },
    });
    await timedRunner.runTransitions(NOW);

    expect(repo.updateStatus).toHaveBeenCalledWith("a1", "active");
    expect(onLotActivated).toHaveBeenCalledWith("a1");
    expect(reportFault).toHaveBeenCalledWith(
      expect.objectContaining({ step: "notify_watchlist_starting", lotId: "a1" }),
    );
  });

  it("still sends the opening notices when the replay throws", async () => {
    const lot = scheduledLot("a1");
    const { repo, track } = lotsRepo({
      findScheduledToActivate: vi.fn().mockResolvedValue([lot]),
    });
    track(lot);
    const lotOpened = { notifyLotOpened: vi.fn().mockResolvedValue(undefined) };
    const reportFault = vi.fn();

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, {}),
      lotOpened,
      onLotActivated: vi.fn().mockRejectedValue(new Error("api restarting")),
      runnerOptions: { reportFault },
    });
    await timedRunner.runTransitions(NOW);

    expect(lotOpened.notifyLotOpened).toHaveBeenCalledWith(lot);
    expect(reportFault).toHaveBeenCalledWith(
      expect.objectContaining({ step: "replay_maximums", lotId: "a1" }),
    );
  });

  it("recovers a replay lost after the lot opened on the next tick", async () => {
    const { repo } = lotsRepo();
    const waiting = new Set(["a1"]);
    const maximumBacklog = {
      listLotIdsAwaitingReplay: vi.fn(async () => [...waiting]),
    };
    const onLotActivated = vi.fn(async (lotId: string) => {
      waiting.delete(lotId);
    });

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, {}),
      onLotActivated,
      runnerOptions: { maximumBacklog },
    });
    await timedRunner.runTransitions(NOW);
    await timedRunner.runTransitions(NOW);

    expect(onLotActivated).toHaveBeenCalledTimes(1);
    expect(onLotActivated).toHaveBeenCalledWith("a1");
  });

  it("keeps sweeping the other lots when one lot's replay keeps failing", async () => {
    const { repo } = lotsRepo();
    const onLotActivated = vi.fn(async (lotId: string) => {
      if (lotId === "bad") throw new Error("poison");
    });
    const reportFault = vi.fn();

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, {}),
      onLotActivated,
      runnerOptions: {
        maximumBacklog: { listLotIdsAwaitingReplay: async () => ["bad", "good"] },
        reportFault,
      },
    });
    await timedRunner.runTransitions(NOW);

    expect(onLotActivated).toHaveBeenCalledWith("good");
    expect(reportFault).toHaveBeenCalledWith(
      expect.objectContaining({ step: "replay_maximums", lotId: "bad" }),
    );
  });

  it("does not replay for a lot another run already opened", async () => {
    const stale = scheduledLot("a1");
    const { repo, track } = lotsRepo({
      findScheduledToActivate: vi.fn().mockResolvedValue([stale]),
    });
    track({ ...stale, status: "active" });
    const onLotActivated = vi.fn().mockResolvedValue(undefined);

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, {}),
      onLotActivated,
    });
    await timedRunner.runTransitions(NOW);

    expect(onLotActivated).not.toHaveBeenCalled();
  });
});

describe("TimedLotTransitionRunner with a failing lot", () => {
  it("activates the lots behind a lot whose activation throws", async () => {
    const bad = scheduledLot("bad");
    const good = scheduledLot("good");
    const { repo, track } = lotsRepo({
      findScheduledToActivate: vi.fn().mockResolvedValue([bad, good]),
    });
    track(bad);
    track(good);
    const reportFault = vi.fn();
    const lotOpened = {
      notifyLotOpened: vi.fn().mockResolvedValue(undefined),
    };
    (repo.updateStatus as ReturnType<typeof vi.fn>).mockImplementation(async (id: string) => {
      if (id === "bad") throw new Error("write failed");
    });

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, {}),
      lotOpened,
      runnerOptions: { reportFault },
    });
    await timedRunner.runTransitions(NOW);

    expect(repo.updateStatus).toHaveBeenCalledWith("good", "active");
    expect(lotOpened.notifyLotOpened).toHaveBeenCalledWith(good);
    expect(reportFault).toHaveBeenCalledWith(
      expect.objectContaining({ step: "activate", lotId: "bad" }),
    );
  });

  it("closes the lots behind a lot whose close throws, and after a failed activation", async () => {
    const ended = [baseLot({ id: "bad", endTime: PAST }), baseLot({ id: "good", endTime: PAST })];
    const { repo, track } = lotsRepo({
      findScheduledToActivate: vi.fn().mockRejectedValue(new Error("query failed")),
      findActivePastEnd: vi.fn().mockResolvedValue(ended),
    });
    for (const lot of ended) track(lot);
    (repo.updateStatus as ReturnType<typeof vi.fn>).mockImplementation(async (id: string) => {
      if (id === "bad") throw new Error("close failed");
    });
    const reportFault = vi.fn();
    const bids = {
      listForLotSettlement: vi.fn().mockResolvedValue([]),
      listDistinctBidderIds: vi.fn().mockResolvedValue([]),
      listDistinctBidderAccounts: vi.fn().mockResolvedValue([]),
      findEligibleBidsForLotClose: vi.fn().mockResolvedValue([]),
    };

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, bids),
      runnerOptions: { reportFault },
    });
    await timedRunner.runTransitions(NOW);

    expect(repo.updateStatus).toHaveBeenCalledWith("good", "ended");
    expect(reportFault).toHaveBeenCalledWith(expect.objectContaining({ step: "activate_scan" }));
    expect(reportFault).toHaveBeenCalledWith(
      expect.objectContaining({ step: "close", lotId: "bad" }),
    );
  });

  it("still closes lots when the ending-soon notices throw", async () => {
    const ended = [baseLot({ id: "a1", endTime: PAST })];
    const { repo, track } = lotsRepo({ findActivePastEnd: vi.fn().mockResolvedValue(ended) });
    track(ended[0] as Lot);
    const reportFault = vi.fn();
    const bids = {
      listForLotSettlement: vi.fn().mockResolvedValue([]),
      listDistinctBidderIds: vi.fn().mockResolvedValue([]),
      listDistinctBidderAccounts: vi.fn().mockResolvedValue([]),
      findEligibleBidsForLotClose: vi.fn().mockResolvedValue([]),
    };
    (repo.findActiveByEndTimeBetween as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error("bad row"),
    );

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, bids),
      watchlist: { listUserIdsForLot: vi.fn() } as never,
      cache: { get: vi.fn(), set: vi.fn() } as never,
      notificationDispatcher: { dispatch: vi.fn() } as never,
      runnerOptions: { reportFault },
    });
    await timedRunner.runTransitions(NOW);

    expect(repo.updateStatus).toHaveBeenCalledWith("a1", "ended");
    expect(reportFault).toHaveBeenCalledWith(expect.objectContaining({ step: "ending_soon" }));
  });

  it("decrements the other Dutch lots when one lot's update throws", async () => {
    const dutch = (id: string) =>
      baseLot({
        id,
        auctionType: "dutch",
        startTime: PAST,
        dutchLastDecrementAt: PAST,
        dutchDecrementIntervalMs: 1_000,
        currentPrice: "500.00",
        reservePrice: "100.00",
        dutchDecrementAmount: "10.00",
      });
    const update = vi.fn(async (id: string) => {
      if (id === "bad") throw new Error("update failed");
      return true;
    });
    const { repo } = lotsRepo({
      findActiveDutchLots: vi.fn().mockResolvedValue([dutch("bad"), dutch("good")]),
      updateDutchCurrentPriceIfMatch: update,
    });
    const reportFault = vi.fn();

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, {}),
      runnerOptions: { reportFault },
    });
    await timedRunner.runDutchDecrements(NOW);

    expect(update).toHaveBeenCalledWith("good", "500.00", "490.00", NOW);
    expect(reportFault).toHaveBeenCalledWith(
      expect.objectContaining({ step: "dutch_decrement", lotId: "bad" }),
    );
  });
});

describe("TimedLotTransitionRunner replay sweep ordering and circuit", () => {
  const bids = {
    listForLotSettlement: vi.fn().mockResolvedValue([]),
    listDistinctBidderIds: vi.fn().mockResolvedValue([]),
    listDistinctBidderAccounts: vi.fn().mockResolvedValue([]),
    findEligibleBidsForLotClose: vi.fn().mockResolvedValue([]),
  };

  it("closes lots before the replay sweep starts", async () => {
    const ended = baseLot({ id: "a1", endTime: PAST });
    const { repo, track } = lotsRepo({ findActivePastEnd: vi.fn().mockResolvedValue([ended]) });
    track(ended);
    const order: string[] = [];
    (repo.updateStatus as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      order.push("close");
    });

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, bids),
      onLotActivated: async () => {
        order.push("replay");
      },
      runnerOptions: { maximumBacklog: { listLotIdsAwaitingReplay: async () => ["other"] } },
    });
    await timedRunner.runTransitions(NOW);

    expect(order).toEqual(["close", "replay"]);
  });

  it("stops the sweep after the replay is unreachable, and the closes already ran", async () => {
    const ended = baseLot({ id: "a1", endTime: PAST });
    const { repo, track } = lotsRepo({ findActivePastEnd: vi.fn().mockResolvedValue([ended]) });
    track(ended);
    const onLotActivated = vi.fn().mockRejectedValue(new ReplayUnavailableError("down"));
    const reportFault = vi.fn();

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, bids),
      onLotActivated,
      runnerOptions: {
        maximumBacklog: { listLotIdsAwaitingReplay: async () => ["l1", "l2", "l3"] },
        reportFault,
      },
    });
    await timedRunner.runTransitions(NOW);

    expect(repo.updateStatus).toHaveBeenCalledWith("a1", "ended");
    expect(onLotActivated).toHaveBeenCalledTimes(1);
    expect(reportFault).toHaveBeenCalledTimes(1);
  });

  it("skips the replay for the lots opening after an unreachable replay, and still opens them", async () => {
    const first = scheduledLot("first");
    const second = scheduledLot("second");
    const { repo, track } = lotsRepo({
      findScheduledToActivate: vi.fn().mockResolvedValue([first, second]),
    });
    track(first);
    track(second);
    const onLotActivated = vi.fn().mockRejectedValue(new ReplayUnavailableError("down"));
    const lotOpened = { notifyLotOpened: vi.fn().mockResolvedValue(undefined) };

    const { timedRunner } = createTimedRunnerStack({
      repos: createFactory(repo, {}),
      lotOpened,
      onLotActivated,
      runnerOptions: { reportFault: vi.fn() },
    });
    await timedRunner.runTransitions(NOW);

    expect(onLotActivated).toHaveBeenCalledTimes(1);
    expect(repo.updateStatus).toHaveBeenCalledWith("second", "active");
    expect(lotOpened.notifyLotOpened).toHaveBeenCalledWith(second);
  });
});
