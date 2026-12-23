import type { AtgSaleOwnershipSnapshot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { scheduleSaleLotsForPublish } from "./sale-publish.pipeline.js";
import type { SaleServiceDeps } from "./sale-types.js";

const NOW = Date.now();

const owned: AtgSaleOwnershipSnapshot = {
  saleStatus: "draft",
  atgRemoteStatus: "published",
  atgLinked: true,
  atgSoldLotCount: 0,
  atgLotCount: 10,
  atgEndedLotCount: 0,
  sellingPlatform: "atg",
  atgDistribution: "public_marketplace",
  saleStartTime: new Date(NOW - 86_400_000).toISOString(),
  saleEndTime: new Date(NOW + 86_400_000).toISOString(),
};
const free: AtgSaleOwnershipSnapshot = { ...owned, atgRemoteStatus: null, sellingPlatform: "free" };

function setup(snapshots: AtgSaleOwnershipSnapshot[]) {
  const updateStatus = vi.fn();
  const lotRepo = {
    findBySaleId: vi.fn().mockResolvedValue([]),
    update: vi.fn(),
    schedulePublishedLot: vi.fn(),
  };
  const saleRepo = {
    findByIdForUpdate: vi.fn().mockResolvedValue({ id: "s1", status: "draft" }),
    updateStatus,
  };
  const getSaleOwnership = vi.fn();
  for (const snapshot of snapshots) getSaleOwnership.mockResolvedValueOnce(snapshot);
  const deps = {
    transactionRunner: { runInTransaction: async (fn: (tx: unknown) => Promise<void>) => fn({}) },
    lotLifecycleRecording: { recordPublished: vi.fn() },
    repoFactory: { forTransaction: () => ({ sale: saleRepo, lot: lotRepo }) },
    saleChannelReader: {
      getSaleOwnership,
      getSaleOwnerships: vi.fn(),
      getLotAtgState: vi.fn(),
      getLotResults: vi.fn(),
    },
  } as unknown as SaleServiceDeps;
  const bundle = {
    sale: { id: "s1", status: "draft" } as Sale,
    lots: [],
    caps: { inheritsLotTiming: false },
  } as never;
  return { deps, bundle, updateStatus, lotRepo, getSaleOwnership };
}

describe("publishing rechecks who owns the sale under the sale lock", () => {
  it("refuses with the ATG sentence and writes nothing when ATG took the sale after the pre-check", async () => {
    // The readiness pre-check saw a free sale; by the time the row is locked, ATG owns it.
    const { deps, bundle, updateStatus, lotRepo, getSaleOwnership } = setup([owned]);

    const result = await scheduleSaleLotsForPublish(deps, "s1", "user-1", bundle);

    expect(getSaleOwnership).toHaveBeenCalledTimes(1);
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error).toMatchObject({
        status: 409,
        code: "sale_on_atg",
        message: "Bidding is open on ATG. Close the ATG auction first.",
      });
    }
    expect(updateStatus).not.toHaveBeenCalled();
    expect(lotRepo.schedulePublishedLot).not.toHaveBeenCalled();
  });

  it("publishes as before when the sale is still free under the lock", async () => {
    const { deps, bundle, updateStatus } = setup([free]);

    const result = await scheduleSaleLotsForPublish(deps, "s1", "user-1", bundle);

    expect(result.isOk()).toBe(true);
    expect(updateStatus).toHaveBeenCalledWith("s1", "scheduled");
  });
});
