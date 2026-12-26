import type { Database } from "@auction/db";
import type { IBidRepository, ILotRepository } from "@auction/persistence/interfaces";
import type { IWatchlistRepository } from "@auction/persistence/interfaces";
import type { IRepositoryFactory, ITransactionRunner } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { LotError } from "../../lib/errors.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import { LotService } from "../lot.service.js";

const LOT_ID = "00000000-0000-4000-8000-000000000001";
const ACTOR = "staff-user-1";

function lot(over: Partial<Lot> = {}): Lot {
  return {
    id: LOT_ID,
    saleId: null,
    lotNumber: null,
    status: "draft",
    title: "Before",
    images: [],
    startingPrice: "100.00",
    reservePrice: "500.00",
    sellerId: "seller-1",
    currentPrice: "100.00",
    minBidIncrement: "10.00",
    startTime: new Date(Date.now() + 86_400_000),
    endTime: new Date(Date.now() + 172_800_000),
    updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    marketingDetails: {},
    ...over,
  } as unknown as Lot;
}

function setup(stored: Lot) {
  const update = vi.fn(async (_id: string, patch: Partial<Lot>) => ({ ...stored, ...patch }));
  const publish = vi.fn().mockResolvedValue(undefined);
  const sink: IDomainEventSink = { publish, withTx: () => sink };
  const lotRepo = {
    findById: vi.fn().mockResolvedValue(stored),
    update,
    updateMarketingDetails: vi.fn(async (_id: string, patch: Lot["marketingDetails"]) => ({
      ...stored,
      marketingDetails: { ...stored.marketingDetails, ...patch },
    })),
  } as unknown as ILotRepository;
  const svc = new LotService({
    lotRepo,
    bids: {} as IBidRepository,
    watchlist: {} as IWatchlistRepository,
    jobScheduler: null,
    lotNotifications: null,
    domainEventSink: sink,
  });
  return { svc, update, publish };
}

const edit = (svc: LotService, input: Record<string, unknown>) =>
  svc.update("staff", LOT_ID, input, ["cataloguer"], { actorUserId: ACTOR });

describe("recording a staff edit of a lot", () => {
  it("records who changed what, with money as strings and seller as an id", async () => {
    const { svc, publish } = setup(lot());

    const result = await edit(svc, {
      reservePrice: "750.00",
      startingPrice: "100.00",
      sellerId: "seller-2",
    });

    expect(result.isOk()).toBe(true);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith({
      aggregateType: "lot",
      aggregateId: LOT_ID,
      eventType: "lot.updated_by_staff",
      payload: {
        changes: {
          reservePrice: { from: "500.00", to: "750.00" },
          sellerId: { from: "seller-1", to: "seller-2" },
        },
      },
      actorUserId: ACTOR,
    });
  });

  it("records nothing when nothing recorded changed", async () => {
    const { svc, publish } = setup(lot());

    const result = await edit(svc, { startingPrice: "100.00", description: "More words" });

    expect(result.isOk()).toBe(true);
    expect(publish).not.toHaveBeenCalled();
  });

  it("records nothing when the edit is refused or the write fails", async () => {
    const refused = setup(lot({ status: "ended" }));
    expect((await edit(refused.svc, { reservePrice: "900.00" })).isErr()).toBe(true);
    expect(refused.publish).not.toHaveBeenCalled();

    const failed = setup(lot());
    failed.update.mockRejectedValueOnce(new LotError("changed", 409));
    expect((await edit(failed.svc, { reservePrice: "900.00" })).isErr()).toBe(true);
    expect(failed.publish).not.toHaveBeenCalled();
  });

  it("records nothing without an acting staff member", async () => {
    const { svc, publish } = setup(lot());
    await svc.update("staff", LOT_ID, { reservePrice: "900.00" }, ["cataloguer"]);
    expect(publish).not.toHaveBeenCalled();
  });

  it("records a changed estimate as strings", async () => {
    const { svc, publish } = setup(
      lot({ marketingDetails: { estimate: { low: "1000", high: "2000", currency: "GBP" } } }),
    );

    await svc.updateMarketingDetails(
      "staff",
      LOT_ID,
      { estimate: { low: "1500", high: "2000", currency: "GBP" } },
      ["cataloguer"],
      ACTOR,
    );

    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "lot.updated_by_staff",
        actorUserId: ACTOR,
        payload: { changes: { estimateLow: { from: "1000", to: "1500" } } },
      }),
    );
  });
});

describe("a change that lands between the read and the lock", () => {
  it("is not attributed to the actor: only their own change is recorded", async () => {
    const read = lot();
    // Another editor raised the reserve before this one took the row lock.
    const locked = lot({ reservePrice: "600.00" });
    const update = vi.fn(async (_id: string, patch: Partial<Lot>) => ({ ...locked, ...patch }));
    const publish = vi.fn().mockResolvedValue(undefined);
    const sink: IDomainEventSink = { publish, withTx: () => sink };
    const lotRepo = {
      findById: vi.fn().mockResolvedValue(read),
      findByIdForUpdate: vi.fn().mockResolvedValue(locked),
      update,
    } as unknown as ILotRepository;
    const svc = new LotService({
      lotRepo,
      bids: {} as IBidRepository,
      watchlist: {} as IWatchlistRepository,
      jobScheduler: null,
      lotNotifications: null,
      domainEventSink: sink,
      transactionRunner: {
        runInTransaction: <T>(fn: (tx: Database) => Promise<T>) => fn({} as Database),
      } as unknown as ITransactionRunner,
      repoFactory: {
        forTransaction: () => ({ lot: lotRepo, bid: {}, sale: {} }),
      } as unknown as IRepositoryFactory,
    });

    await edit(svc, { title: "After", reservePrice: "600.00" });

    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: { changes: { title: { from: "Before", to: "After" } } },
      }),
    );
  });
});
