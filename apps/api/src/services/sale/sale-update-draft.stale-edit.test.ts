import type { ILotRepository, ISaleRepository } from "@auction/persistence/interfaces";
import type { Sale } from "@auction/types";
import { STALE_EDIT_CODE } from "@auction/validators";
import { describe, expect, it, vi } from "vitest";
import { LotError } from "../../lib/errors.js";
import type { SaleServiceDeps } from "./sale-types.js";
import { type UpdateSaleBody, updateDraftSale } from "./sale-update-draft.js";

const LOADED = new Date("2026-12-01T10:00:00.000Z");
const CHANGED = new Date("2026-12-01T10:05:00.000Z");

function sale(over: Partial<Sale> = {}): Sale {
  return {
    id: "sale-1",
    title: "Evening",
    description: null,
    coverImages: [],
    categoryId: null,
    deliveryMode: "online",
    allowOnlineBidsBeforeGoLive: false,
    streamUrl: null,
    heroPresentation: "cover",
    heroVideoUrl: null,
    status: "draft",
    startTime: new Date("2026-12-10T10:00:00Z"),
    endTime: new Date("2026-12-17T10:00:00Z"),
    previewStartTime: null,
    timeZone: "Europe/London",
    buyerPremiumRate: "0.25",
    buyerPremiumTiers: null,
    terms: null,
    createdAt: new Date(),
    updatedAt: LOADED,
    ...over,
  } as Sale;
}

function setup(stored: Sale) {
  const update = vi.fn(async (_id: string, patch: Partial<Sale>) => ({ ...stored, ...patch }));
  const deps = {
    saleRepo: {
      findById: vi.fn().mockResolvedValue(stored),
      update,
    } as unknown as ISaleRepository,
    lotRepo: { findBySaleId: vi.fn().mockResolvedValue([]) } as unknown as ILotRepository,
    resolvePlatformCatalogLegalEntityId: async () => "le-1",
  } as unknown as SaleServiceDeps;
  const run = (patch: Record<string, unknown>) =>
    updateDraftSale(deps, "staff", stored.id, patch as UpdateSaleBody, ["administrator"]);
  return { run, update };
}

describe("editing a sale someone else has saved since it was loaded", () => {
  it("saves, and hands the repository the token to compare, when it matches", async () => {
    const { run, update } = setup(sale());

    const result = await run({ title: "Morning", expectedUpdatedAt: LOADED.toISOString() });

    expect(result.isOk()).toBe(true);
    expect(update).toHaveBeenCalledWith(
      "sale-1",
      expect.not.objectContaining({
        expectedUpdatedAt: expect.anything(),
      }),
      { expectedUpdatedAt: LOADED },
    );
  });

  it("answers 409 stale_version with when it changed, and writes nothing, on a mismatch", async () => {
    const { run, update } = setup(sale({ updatedAt: CHANGED }));

    const result = await run({ title: "Morning", expectedUpdatedAt: LOADED.toISOString() });

    expect(result.isErr()).toBe(true);
    if (!result.isErr()) return;
    expect(result.error).toBeInstanceOf(LotError);
    expect(result.error.status).toBe(409);
    expect((result.error as LotError).code).toBe(STALE_EDIT_CODE);
    expect((result.error as LotError).meta).toEqual({ currentUpdatedAt: CHANGED.toISOString() });
    expect(update).not.toHaveBeenCalled();
  });

  it("answers the same when the repository's compare-and-set loses a race", async () => {
    const { run, update } = setup(sale());
    update.mockRejectedValueOnce(
      new LotError("changed", 409, STALE_EDIT_CODE, { currentUpdatedAt: CHANGED.toISOString() }),
    );

    const result = await run({ title: "Morning", expectedUpdatedAt: LOADED.toISOString() });

    expect(result.isErr() && (result.error as LotError).code).toBe(STALE_EDIT_CODE);
  });

  it("guards the edits a published sale still takes", async () => {
    const { run, update } = setup(sale({ status: "scheduled", updatedAt: CHANGED }));

    const mismatch = await run({ title: "Morning", expectedUpdatedAt: LOADED.toISOString() });
    expect(mismatch.isErr() && (mismatch.error as LotError).code).toBe(STALE_EDIT_CODE);

    const match = await run({ title: "Morning", expectedUpdatedAt: CHANGED.toISOString() });
    expect(match.isOk()).toBe(true);
    expect(update).toHaveBeenCalledWith(
      "sale-1",
      { title: "Morning" },
      { expectedUpdatedAt: CHANGED },
    );
  });

  it("is unchanged for a writer that sends no token", async () => {
    const { run, update } = setup(sale({ updatedAt: CHANGED }));

    const result = await run({ title: "Morning" });

    expect(result.isOk()).toBe(true);
    expect(update).toHaveBeenCalledWith("sale-1", expect.objectContaining({ title: "Morning" }));
    expect(update.mock.calls[0]).toHaveLength(2);
  });
});
