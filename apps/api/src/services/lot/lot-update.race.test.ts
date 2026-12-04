import type { Database } from "@auction/db";
import type { IBidRepository, ILotRepository } from "@auction/persistence/interfaces";
import type {
  IRepositoryFactory,
  ITransactionRunner,
  IWatchlistRepository,
} from "@auction/persistence/interfaces";
import { LOT_STATUS_CHANGED_CODE } from "@auction/persistence/lib";
import type { Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { LotError } from "../../lib/errors.js";
import { LotService } from "../lot.service.js";
import {
  LIVE_LOT_BIDDING_LOCKED_MESSAGE,
  isLotStatusChanged,
  touchesFieldsFrozenOnLiveLot,
} from "./lot-live-edit.js";

const LOT_ID = "00000000-0000-4000-8000-000000000001";

const scheduledLot = {
  id: LOT_ID,
  saleId: null,
  lotNumber: null,
  status: "scheduled",
  title: "Before",
  images: ["old.jpg"],
  startingPrice: "100.00",
  currentPrice: "100.00",
  reservePrice: "500.00",
  minBidIncrement: "10.00",
  startTime: new Date(Date.now() + 86_400_000),
  endTime: new Date(Date.now() + 172_800_000),
} as unknown as Lot;

/** The lot opened and took a bid between the editor's read and the write. */
const openedLot: Lot = { ...scheduledLot, status: "active", currentPrice: "1100.00" };

function setup(opts: { withTransaction: boolean }) {
  const update = vi.fn(async (_id: string, patch: Partial<Lot>) => ({
    ...scheduledLot,
    ...patch,
  }));
  const findByIdForUpdate = vi.fn(async () => openedLot);
  // The editor first sees the lot scheduled; every later read sees it live.
  const findById = vi.fn().mockResolvedValueOnce(scheduledLot).mockResolvedValue(openedLot);
  const lotRepo = { findById, findByIdForUpdate, update } as unknown as ILotRepository;
  const repoFactory = {
    forTransaction: () => ({ lot: lotRepo, bid: {}, sale: {} }),
  } as unknown as IRepositoryFactory;
  const svc = new LotService({
    lotRepo,
    bids: {} as IBidRepository,
    watchlist: {} as IWatchlistRepository,
    jobScheduler: null,
    lotNotifications: null,
    ...(opts.withTransaction
      ? {
          transactionRunner: {
            runInTransaction: <T>(fn: (tx: Database) => Promise<T>) => fn({} as Database),
          } as unknown as ITransactionRunner,
          repoFactory,
        }
      : {}),
  });
  return { svc, update, findByIdForUpdate, findById };
}

const edit = (svc: LotService, input: Parameters<LotService["update"]>[2]) =>
  svc.update("staff", LOT_ID, input, ["cataloguer"]);

describe("editing a lot as it opens", () => {
  it("refuses bidding-field changes once the lot is live and leaves the price alone", async () => {
    const { svc, update, findByIdForUpdate } = setup({ withTransaction: true });

    const result = await edit(svc, {
      title: "After",
      startingPrice: "50.00",
      reservePrice: "10.00",
    } as never);

    expect(findByIdForUpdate).toHaveBeenCalledWith(LOT_ID);
    expect(result.isErr() && result.error.status).toBe(409);
    expect(result.isErr() && result.error.message).toBe(LIVE_LOT_BIDDING_LOCKED_MESSAGE);
    expect(update).not.toHaveBeenCalled();
  });

  it("still saves the allowed fields when the edit carries nothing frozen", async () => {
    const { svc, update } = setup({ withTransaction: true });

    const result = await edit(svc, { images: ["new.jpg"] });

    expect(result.isOk()).toBe(true);
    expect(update).toHaveBeenCalledWith(
      LOT_ID,
      { images: ["new.jpg"] },
      { onlyIfStatus: "active" },
    );
  });

  it("saves an ordinary scheduled-lot edit under the row lock", async () => {
    const { svc, update, findByIdForUpdate } = setup({ withTransaction: true });
    findByIdForUpdate.mockResolvedValueOnce(scheduledLot);

    const result = await edit(svc, { title: "After" });

    expect(result.isOk()).toBe(true);
    expect(update).toHaveBeenCalledWith(LOT_ID, { title: "After" }, { onlyIfStatus: "scheduled" });
  });

  it("is also refused by the guarded write when no transaction is available", async () => {
    const { svc, update } = setup({ withTransaction: false });
    update.mockRejectedValueOnce(new LotError("moved", 409, LOT_STATUS_CHANGED_CODE));

    const result = await edit(svc, { title: "After", minBidIncrement: "25.00" } as never);

    expect(result.isErr() && result.error.status).toBe(409);
    expect(result.isErr() && result.error.message).toBe(LIVE_LOT_BIDDING_LOCKED_MESSAGE);
  });
});

describe("live lot edit rule", () => {
  it("allows images only", () => {
    expect(touchesFieldsFrozenOnLiveLot({ images: ["a.jpg"] })).toBe(false);
    expect(touchesFieldsFrozenOnLiveLot({ images: ["a.jpg"] })).toBe(false);
    for (const frozen of [
      { startingPrice: "1.00" },
      { reservePrice: null },
      { minBidIncrement: "5.00" },
      { auctionType: "english" },
      { startTime: new Date() },
      { endTime: new Date() },
    ]) {
      expect(touchesFieldsFrozenOnLiveLot(frozen as never)).toBe(true);
    }
  });

  it("recognises the repository's status-changed refusal", () => {
    expect(isLotStatusChanged(new LotError("x", 409, LOT_STATUS_CHANGED_CODE))).toBe(true);
    expect(isLotStatusChanged(new LotError("x", 409))).toBe(false);
    expect(isLotStatusChanged(new Error("x"))).toBe(false);
  });
});

describe("moving a draft lot to another sale", () => {
  const OLD_SALE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const NEW_SALE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const start = new Date(Date.now() + 86_400_000);
  const end = new Date(Date.now() + 172_800_000);
  const draftLot = {
    ...scheduledLot,
    status: "draft",
    saleId: OLD_SALE,
    lotNumber: 1,
    startTime: start,
    endTime: end,
  } as Lot;
  const draftSale = (id: string) =>
    ({
      id,
      status: "draft",
      deliveryMode: "online",
      allowOnlineBidsBeforeGoLive: false,
      startTime: new Date(Date.now() + 43_200_000),
      endTime: new Date(Date.now() + 604_800_000),
    }) as unknown as Sale;

  it("takes both sale locks in id order before the lot lock and numbers the lot from what is committed", async () => {
    const calls: string[] = [];
    const txSaleRepo = {
      findByIdForUpdate: vi.fn(async (id: string) => {
        calls.push(`sale:${id}`);
        return draftSale(id);
      }),
      findById: vi.fn(async (id: string) => draftSale(id)),
    };
    const txLotRepo = {
      findByIdForUpdate: vi.fn(async () => {
        calls.push("lot");
        return draftLot;
      }),
      // A lot numbered 4 was attached after the editor's first read.
      findBySaleId: vi.fn(async () => [{ id: "other", lotNumber: 4 } as Lot]),
      update: vi.fn(async (_id: string, patch: Partial<Lot>) => ({ ...draftLot, ...patch })),
    };
    const rootLotRepo = {
      findById: vi.fn(async () => draftLot),
      findBySaleId: vi.fn(async () => []),
    };
    const svc = new LotService({
      lotRepo: rootLotRepo as unknown as ILotRepository,
      saleRepo: { findById: vi.fn(async (id: string) => draftSale(id)) } as never,
      bids: {} as IBidRepository,
      watchlist: {} as IWatchlistRepository,
      jobScheduler: null,
      lotNotifications: null,
      transactionRunner: {
        runInTransaction: <T>(fn: (tx: Database) => Promise<T>) => fn({} as Database),
      } as unknown as ITransactionRunner,
      repoFactory: {
        forTransaction: () => ({ lot: txLotRepo, bid: {}, sale: txSaleRepo }),
      } as unknown as IRepositoryFactory,
    });

    const result = await edit(svc, { saleId: NEW_SALE });

    expect(result.isOk()).toBe(true);
    expect(calls).toEqual([`sale:${NEW_SALE}`, `sale:${OLD_SALE}`, "lot"]);
    expect(txLotRepo.update).toHaveBeenCalledWith(
      LOT_ID,
      expect.objectContaining({ saleId: NEW_SALE, lotNumber: 5 }),
      { onlyIfStatus: "draft" },
    );
  });
  it("refuses the move when the lot was already in another sale before the locks were taken", async () => {
    const txSaleRepo = {
      findByIdForUpdate: vi.fn(async (id: string) => draftSale(id)),
      findById: vi.fn(async (id: string) => draftSale(id)),
    };
    const txLotRepo = {
      // Someone moved the lot to a third sale after this edit read it.
      findByIdForUpdate: vi.fn(async () => ({
        ...draftLot,
        saleId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      })),
      findBySaleId: vi.fn(async () => []),
      update: vi.fn(),
    };
    const svc = new LotService({
      lotRepo: {
        findById: vi.fn(async () => draftLot),
        findBySaleId: vi.fn(async () => []),
      } as unknown as ILotRepository,
      saleRepo: { findById: vi.fn(async (id: string) => draftSale(id)) } as never,
      bids: {} as IBidRepository,
      watchlist: {} as IWatchlistRepository,
      jobScheduler: null,
      lotNotifications: null,
      transactionRunner: {
        runInTransaction: <T>(fn: (tx: Database) => Promise<T>) => fn({} as Database),
      } as unknown as ITransactionRunner,
      repoFactory: {
        forTransaction: () => ({ lot: txLotRepo, bid: {}, sale: txSaleRepo }),
      } as unknown as IRepositoryFactory,
    });

    const result = await edit(svc, { saleId: NEW_SALE });

    expect(result.isErr() && result.error.status).toBe(409);
    expect(txLotRepo.update).not.toHaveBeenCalled();
  });
});
