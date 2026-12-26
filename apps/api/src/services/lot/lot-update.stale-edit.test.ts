import type { IBidRepository, ILotRepository } from "@auction/persistence/interfaces";
import type { IWatchlistRepository } from "@auction/persistence/interfaces";
import type { Lot } from "@auction/types";
import { STALE_EDIT_CODE } from "@auction/validators";
import { describe, expect, it, vi } from "vitest";
import { LotError } from "../../lib/errors.js";
import { LotService } from "../lot.service.js";

const LOT_ID = "00000000-0000-4000-8000-000000000001";
const LOADED = new Date("2026-12-01T10:00:00.000Z");
const CHANGED = new Date("2026-12-01T10:05:00.000Z");

function lot(over: Partial<Lot> = {}): Lot {
  return {
    id: LOT_ID,
    saleId: null,
    lotNumber: null,
    status: "draft",
    title: "Before",
    images: [],
    startingPrice: "100.00",
    currentPrice: "100.00",
    minBidIncrement: "10.00",
    startTime: new Date(Date.now() + 86_400_000),
    endTime: new Date(Date.now() + 172_800_000),
    updatedAt: LOADED,
    ...over,
  } as unknown as Lot;
}

function setup(stored: Lot) {
  const update = vi.fn(async (_id: string, patch: Partial<Lot>) => ({ ...stored, ...patch }));
  const updateMarketingDetails = vi.fn(async () => stored);
  const lotRepo = {
    findById: vi.fn().mockResolvedValue(stored),
    update,
    updateMarketingDetails,
  } as unknown as ILotRepository;
  const svc = new LotService({
    lotRepo,
    bids: {} as IBidRepository,
    watchlist: {} as IWatchlistRepository,
    jobScheduler: null,
    lotNotifications: null,
  });
  return { svc, update, updateMarketingDetails };
}

const edit = (svc: LotService, expectedUpdatedAt?: Date) =>
  svc.update(
    "staff",
    LOT_ID,
    { title: "After" },
    ["cataloguer"],
    expectedUpdatedAt ? { expectedUpdatedAt } : undefined,
  );

describe("editing a lot someone else has saved since it was loaded", () => {
  it("saves, and hands the repository the token to compare, when it matches", async () => {
    const { svc, update } = setup(lot());

    const result = await edit(svc, new Date(LOADED));

    expect(result.isOk()).toBe(true);
    expect(update).toHaveBeenCalledWith(
      LOT_ID,
      { title: "After" },
      { onlyIfStatus: "draft", expectedUpdatedAt: LOADED },
    );
  });

  it("answers 409 stale_version with when it changed, and writes nothing, on a mismatch", async () => {
    const { svc, update } = setup(lot({ updatedAt: CHANGED }));

    const result = await edit(svc, LOADED);

    expect(result.isErr()).toBe(true);
    if (!result.isErr()) return;
    expect(result.error).toBeInstanceOf(LotError);
    expect(result.error.status).toBe(409);
    expect((result.error as LotError).code).toBe(STALE_EDIT_CODE);
    expect((result.error as LotError).meta).toEqual({ currentUpdatedAt: CHANGED.toISOString() });
    expect(update).not.toHaveBeenCalled();
  });

  it("answers the same when the repository's compare-and-set loses a race", async () => {
    const { svc, update } = setup(lot());
    update.mockRejectedValueOnce(
      new LotError("changed", 409, STALE_EDIT_CODE, { currentUpdatedAt: CHANGED.toISOString() }),
    );

    const result = await edit(svc, LOADED);

    expect(result.isErr() && result.error.status).toBe(409);
    expect(result.isErr() && (result.error as LotError).code).toBe(STALE_EDIT_CODE);
  });

  it("saves photos on a live lot whose updatedAt has moved, without comparing a token", async () => {
    const { svc, update } = setup(lot({ status: "active", updatedAt: CHANGED }));

    const result = await svc.update("staff", LOT_ID, { images: ["a.jpg"] }, ["cataloguer"], {
      expectedUpdatedAt: LOADED,
    });

    expect(result.isOk()).toBe(true);
    expect(update).toHaveBeenCalledWith(LOT_ID, { images: ["a.jpg"] }, { onlyIfStatus: "active" });
  });

  it("is unchanged for a writer that sends no token", async () => {
    const { svc, update } = setup(lot({ updatedAt: CHANGED }));

    const result = await edit(svc);

    expect(result.isOk()).toBe(true);
    expect(update).toHaveBeenCalledWith(LOT_ID, { title: "After" }, { onlyIfStatus: "draft" });
  });
});

describe("saving catalogue copy of a lot someone else has saved since it was loaded", () => {
  const copy = (svc: LotService, expectedUpdatedAt?: Date) =>
    svc.updateMarketingDetails(
      "staff",
      LOT_ID,
      { artistNote: "A note" },
      ["cataloguer"],
      undefined,
      expectedUpdatedAt,
    );

  it("saves, and hands the repository the token to compare, when it matches", async () => {
    const { svc, updateMarketingDetails } = setup(lot());

    const result = await copy(svc, new Date(LOADED));

    expect(result.isOk()).toBe(true);
    expect(updateMarketingDetails).toHaveBeenCalledWith(
      LOT_ID,
      { artistNote: "A note" },
      { expectedUpdatedAt: LOADED },
    );
  });

  it("answers 409 stale_version with when it changed, and writes nothing, on a mismatch", async () => {
    const { svc, updateMarketingDetails } = setup(lot({ updatedAt: CHANGED }));

    const result = await copy(svc, LOADED);

    expect(result.isErr()).toBe(true);
    if (!result.isErr()) return;
    expect(result.error.status).toBe(409);
    expect((result.error as LotError).code).toBe(STALE_EDIT_CODE);
    expect((result.error as LotError).meta).toEqual({ currentUpdatedAt: CHANGED.toISOString() });
    expect(updateMarketingDetails).not.toHaveBeenCalled();
  });

  it("answers the same when the repository's compare-and-set loses a race", async () => {
    const { svc, updateMarketingDetails } = setup(lot());
    updateMarketingDetails.mockRejectedValueOnce(
      new LotError("changed", 409, STALE_EDIT_CODE, { currentUpdatedAt: CHANGED.toISOString() }),
    );

    const result = await copy(svc, LOADED);

    expect(result.isErr() && result.error.status).toBe(409);
    expect(result.isErr() && (result.error as LotError).code).toBe(STALE_EDIT_CODE);
  });

  it("saves the copy of a live lot whose updatedAt has moved, without comparing a token", async () => {
    const { svc, updateMarketingDetails } = setup(lot({ status: "active", updatedAt: CHANGED }));

    const result = await copy(svc, LOADED);

    expect(result.isOk()).toBe(true);
    expect(updateMarketingDetails).toHaveBeenCalledWith(LOT_ID, { artistNote: "A note" });
  });

  it("takes no token for granted when none is sent", async () => {
    const { svc, updateMarketingDetails } = setup(lot({ updatedAt: CHANGED }));

    const result = await copy(svc);

    expect(result.isOk()).toBe(true);
    expect(updateMarketingDetails).toHaveBeenCalledWith(LOT_ID, { artistNote: "A note" });
  });
});
