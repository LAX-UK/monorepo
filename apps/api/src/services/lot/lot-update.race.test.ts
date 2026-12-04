import type { Database } from "@auction/db";
import type { IBidRepository, ILotRepository } from "@auction/persistence/interfaces";
import type {
  IRepositoryFactory,
  ITransactionRunner,
  IWatchlistRepository,
} from "@auction/persistence/interfaces";
import { LOT_STATUS_CHANGED_CODE } from "@auction/persistence/lib";
import type { Lot } from "@auction/types";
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
    forConnection: () => ({ lot: lotRepo, bid: {} }),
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
