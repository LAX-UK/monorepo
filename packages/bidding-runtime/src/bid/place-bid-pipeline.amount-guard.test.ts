import type { Database } from "@auction/db";
import type { IBidRepository, ILotRepository } from "@auction/persistence/interfaces";
import type { Bid, Lot } from "@auction/types";
import { ok } from "neverthrow";
import { describe, expect, it, vi } from "vitest";
import { BidError } from "../bid-error.js";
import { DEFAULT_BID_POLICY } from "../bid-policy.js";
import { LotStrategyFactory } from "../strategies/lot-strategy.factory.js";
import type { BidAmountAssessment, IBidAmountGuard } from "./bid-amount-guard.js";
import { type PlaceBidPipelineDeps, runPlaceBidInTransaction } from "./place-bid-pipeline.js";

const tx = {} as Database;

function lotRow(): Lot {
  const now = new Date();
  return {
    id: "lot-1",
    saleId: "sale-1",
    status: "active",
    auctionType: "english",
    startingPrice: "100.00",
    currentPrice: "100.00",
    reservePrice: null,
    minBidIncrement: "10.00",
    endTime: new Date(now.getTime() + 3_600_000),
    marketingDetails: {},
  } as unknown as Lot;
}

const assessment = (over: Partial<BidAmountAssessment> = {}) =>
  ({ ceiling: "1000.00", cappedMaximum: undefined, plan: {}, ...over }) as BidAmountAssessment;

function setup(
  options: {
    guard?: Partial<IBidAmountGuard>;
    limitFails?: boolean;
    amountGuard?: IBidAmountGuard | null;
  } = {},
) {
  const calls: string[] = [];
  const created: Record<string, unknown>[] = [];
  const amountGuard: IBidAmountGuard = {
    assertBeforeTransaction: vi.fn(),
    assessInTransaction: vi.fn(async () => {
      calls.push("ceiling");
      return assessment();
    }),
    confirmInTransaction: vi.fn(async () => {
      calls.push("confirm");
      return false;
    }),
    recordCommitted: vi.fn(),
    ...options.guard,
  };
  const resolve = vi.fn(async (_bids, _lotId, _lot, last: Bid) => last);
  const deps = {
    strategyFactory: new LotStrategyFactory(),
    saleroomBidGate: { assertCanBidOnLot: vi.fn(async () => ok(undefined)) },
    saleroomSessionLookup: null,
    antiShillingGuard: null,
    proxyResolver: { resolve, cancelViolatingProxyBids: vi.fn() },
    earlyCloseHandler: { tryEarlyClose: vi.fn(async () => null) },
    criticalNotificationStager: { stageInTransaction: vi.fn() },
    notificationCoordinator: {},
    repos: {},
    englishOnlyAuctions: false,
    bidPolicy: DEFAULT_BID_POLICY,
    domainEventSink: null,
    limitGuard: {
      assertInTransaction: vi.fn(async () => {
        calls.push("limits");
        if (options.limitFails) throw new BidError("over the limit", 403, "organisation_limit");
      }),
    },
    amountGuard: options.amountGuard === undefined ? amountGuard : options.amountGuard,
  } as unknown as PlaceBidPipelineDeps;
  const lots = {
    findByIdForUpdate: vi.fn(async () => lotRow()),
    updateCurrentPrice: vi.fn(),
    extendEndTime: vi.fn(),
  } as unknown as ILotRepository;
  const bids = {
    findWinningBid: vi.fn(async () => null),
    listDistinctBidderIds: vi.fn(async () => []),
    create: vi.fn(async (row: Record<string, unknown>) => {
      created.push(row);
      return { id: "bid-1", ...row } as unknown as Bid;
    }),
    markWinningBid: vi.fn(),
  } as unknown as IBidRepository;
  const run = (input: Record<string, unknown>) =>
    runPlaceBidInTransaction(
      deps,
      {
        placedByUserId: "user-1",
        buyerLegalEntityId: "le-1",
        lotId: "lot-1",
        amount: 110,
        pendingProxyCancels: [],
        ...input,
      },
      lots,
      bids,
      tx,
    );
  return { run, calls, created, amountGuard, resolve };
}

describe("the bid pipeline with the amount guard", () => {
  it("checks the strategy, then the ceiling, then the organisation limits, then the confirmation", async () => {
    const { run, calls, amountGuard } = setup();
    await run({});
    expect(calls).toEqual(["ceiling", "limits", "confirm"]);
    expect(amountGuard.assessInTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ lotId: "lot-1", amount: 110 }),
      expect.objectContaining({ id: "lot-1" }),
    );
  });

  it("answers a bid below the minimum before any size check", async () => {
    const { run, calls } = setup();
    await expect(run({ amount: 105 })).rejects.toBeInstanceOf(BidError);
    expect(calls).toEqual([]);
  });

  it("does not ask anyone to confirm a bid that a limit refuses", async () => {
    const { run, calls } = setup({ limitFails: true });
    await expect(run({})).rejects.toMatchObject({ code: "organisation_limit" });
    expect(calls).toEqual(["ceiling", "limits"]);
  });

  it("refuses at the ceiling before the limits are read", async () => {
    const { run, calls } = setup({
      guard: {
        assessInTransaction: vi.fn(async () => {
          calls.push("ceiling");
          throw new BidError("above", 400, "bid_above_ceiling");
        }),
      },
    });
    await expect(run({})).rejects.toMatchObject({ code: "bid_above_ceiling" });
    expect(calls).toEqual(["ceiling"]);
  });

  it("saves nothing when the confirmation is refused", async () => {
    const { run, created } = setup({
      guard: {
        confirmInTransaction: vi.fn(async () => {
          throw new BidError("confirm", 409, "large_bid_confirmation_required");
        }),
      },
    });
    await expect(run({})).rejects.toMatchObject({ code: "large_bid_confirmation_required" });
    expect(created).toEqual([]);
  });

  it("bids a capped maximum, and checks the limits on the capped figure", async () => {
    const { run, created, calls } = setup({
      guard: {
        assessInTransaction: vi.fn(async () => {
          calls.push("ceiling");
          return assessment({ cappedMaximum: 1000 });
        }),
      },
    });
    await run({ maxAutoBidAmount: 5000, autoBidStepAmount: 10 });
    expect(created[0]).toMatchObject({ amount: "110.00", maxAutoBidAmount: "1000.00" });
  });

  it("gives the proxy answers the ceiling", async () => {
    const { run, resolve } = setup();
    await run({ maxAutoBidAmount: 500, autoBidStepAmount: 10 });
    expect(resolve).toHaveBeenCalledWith(
      expect.anything(),
      "lot-1",
      expect.anything(),
      expect.anything(),
      tx,
      [],
      "1000.00",
    );
  });

  it("works unchanged where no guard is wired", async () => {
    const { run, resolve, created } = setup({ amountGuard: null });
    await run({ maxAutoBidAmount: 5000, autoBidStepAmount: 10 });
    expect(created[0]).toMatchObject({ maxAutoBidAmount: "5000.00" });
    expect(resolve).toHaveBeenCalledWith(
      expect.anything(),
      "lot-1",
      expect.anything(),
      expect.anything(),
      tx,
      [],
      null,
    );
  });
});
