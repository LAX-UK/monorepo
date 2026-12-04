import type { Database } from "@auction/db";
import type { Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { rollbackSalePublishOnScheduleFailure } from "../../lib/lot-schedule-jobs.js";
import { detachLotFromSale } from "./sale-lot-membership.js";
import { SalePublishService, UNPUBLISH_LOT_OPENED_MESSAGE } from "./sale-publish.service.js";
import type { SaleServiceDeps } from "./sale-types.js";

const SALE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const mkSale = (status: Sale["status"]): Sale =>
  ({ id: SALE_ID, status, deliveryMode: "online" }) as unknown as Sale;

const mkLot = (id: string, status: Lot["status"], saleId: string | null = SALE_ID): Lot =>
  ({ id, saleId, status, title: id, images: [] }) as unknown as Lot;

const runner = {
  runInTransaction: <T>(fn: (tx: Database) => Promise<T>) => fn({} as Database),
};

/** Repositories that log every lock and write in the order it happens. */
function loggingRepos(opts: {
  saleStatusUnderLock?: Sale["status"];
  lotsInSale: Lot[];
  lockedLots?: Record<string, Lot | null>;
}) {
  const calls: string[] = [];
  const lotRepo = {
    findBySaleId: vi.fn(async () => opts.lotsInSale),
    findById: vi.fn(async (id: string) => opts.lotsInSale.find((l) => l.id === id) ?? null),
    findByIdForUpdate: vi.fn(async (id: string) => {
      calls.push(`lot.lock:${id}`);
      return opts.lockedLots
        ? (opts.lockedLots[id] ?? null)
        : (opts.lotsInSale.find((l) => l.id === id) ?? null);
    }),
    updateStatus: vi.fn(async (id: string, status: string) => {
      calls.push(`lot.status:${id}:${status}`);
    }),
    clearSaleId: vi.fn(async (id: string) => {
      calls.push(`lot.detach:${id}`);
    }),
  };
  const saleRepo = {
    findById: vi.fn(async () => mkSale("scheduled")),
    findByIdForUpdate: vi.fn(async () => {
      calls.push("sale.lock");
      return mkSale(opts.saleStatusUnderLock ?? "scheduled");
    }),
    updateStatus: vi.fn(async (_id: string, status: string) => {
      calls.push(`sale.status:${status}`);
    }),
  };
  return { calls, lotRepo, saleRepo };
}

function unpublishDeps(repos: ReturnType<typeof loggingRepos>, calls: string[]) {
  return {
    saleRepo: repos.saleRepo,
    lotRepo: repos.lotRepo,
    transactionRunner: runner,
    lotLifecycleRecording: {
      recordUnpublished: vi.fn(async () => {
        calls.push("recorded");
      }),
    },
    repoFactory: { forTransaction: () => ({ lot: repos.lotRepo, sale: repos.saleRepo }) },
    jobScheduler: {
      cancelLotJobs: vi.fn(async (id: string) => {
        calls.push(`jobs.cancel:${id}`);
      }),
    },
    domainEventSink: null,
  } as unknown as SaleServiceDeps;
}

const unpublish = (deps: SaleServiceDeps) =>
  new SalePublishService(deps).unpublish("staff-1", "staff", SALE_ID, ["administrator"]);

describe("unpublishing a sale", () => {
  it("locks the sale, then each lot, and cancels jobs only after the change committed", async () => {
    const repos = loggingRepos({ lotsInSale: [mkLot("a", "scheduled"), mkLot("b", "scheduled")] });
    const result = await unpublish(unpublishDeps(repos, repos.calls));

    expect(result.isOk()).toBe(true);
    expect(repos.calls).toEqual([
      "sale.lock",
      "lot.lock:a",
      "lot.lock:b",
      "lot.status:a:draft",
      "recorded",
      "lot.status:b:draft",
      "recorded",
      "sale.status:draft",
      "jobs.cancel:a",
      "jobs.cancel:b",
    ]);
  });

  it("refuses the whole change when a lot opened after the sale was read", async () => {
    const a = mkLot("a", "scheduled");
    const b = mkLot("b", "scheduled");
    const repos = loggingRepos({
      lotsInSale: [a, b],
      lockedLots: { a, b: { ...b, status: "active" } as Lot },
    });

    const result = await unpublish(unpublishDeps(repos, repos.calls));

    expect(result.isErr() && result.error.status).toBe(409);
    expect(result.isErr() && result.error.message).toBe(UNPUBLISH_LOT_OPENED_MESSAGE);
    expect(repos.lotRepo.updateStatus).not.toHaveBeenCalled();
    expect(repos.saleRepo.updateStatus).not.toHaveBeenCalled();
    expect(repos.calls.some((c) => c.startsWith("jobs.cancel"))).toBe(false);
  });

  it("refuses when the sale is no longer scheduled once it is locked", async () => {
    const repos = loggingRepos({
      lotsInSale: [mkLot("a", "scheduled")],
      saleStatusUnderLock: "active",
    });

    const result = await unpublish(unpublishDeps(repos, repos.calls));

    expect(result.isErr() && result.error.status).toBe(409);
    expect(repos.lotRepo.updateStatus).not.toHaveBeenCalled();
  });
});

describe("rolling back a publish", () => {
  it("takes the sale lock before it touches any lot", async () => {
    const lots = [mkLot("a", "scheduled")];
    const repos = loggingRepos({ lotsInSale: lots });

    await rollbackSalePublishOnScheduleFailure({
      jobScheduler: null,
      lotRepo: repos.lotRepo,
      saleRepo: repos.saleRepo,
      transactionRunner: runner,
      repoFactory: { forTransaction: () => ({ lot: repos.lotRepo, sale: repos.saleRepo }) },
      lotLifecycleRecording: { recordUnpublished: vi.fn(async () => undefined) },
      saleId: SALE_ID,
      lots,
      scheduledLotIds: [],
    } as never);

    expect(repos.calls[0]).toBe("sale.lock");
    expect(repos.calls).toEqual(["sale.lock", "lot.status:a:draft", "sale.status:draft"]);
  });
});

describe("detaching a lot from a sale", () => {
  const detach = (deps: SaleServiceDeps) =>
    detachLotFromSale(deps, "staff", SALE_ID, "a", ["cataloguer"]);

  function detachDeps(repos: ReturnType<typeof loggingRepos>) {
    return {
      saleRepo: { ...repos.saleRepo, findById: vi.fn(async () => mkSale("draft")) },
      lotRepo: repos.lotRepo,
      transactionRunner: runner,
      lotLifecycleRecording: { recordDetached: vi.fn(async () => undefined) },
      repoFactory: { forTransaction: () => ({ lot: repos.lotRepo, sale: repos.saleRepo }) },
      saleChannelReader: null,
    } as unknown as SaleServiceDeps;
  }

  it("locks the sale before the lot", async () => {
    const repos = loggingRepos({
      lotsInSale: [mkLot("a", "draft")],
      saleStatusUnderLock: "draft",
    });

    const result = await detach(detachDeps(repos));

    expect(result.isOk()).toBe(true);
    expect(repos.calls).toEqual(["sale.lock", "lot.lock:a", "lot.detach:a"]);
  });

  it("detaches nothing when the sale was published while the request waited for the lock", async () => {
    const repos = loggingRepos({
      lotsInSale: [mkLot("a", "draft")],
      saleStatusUnderLock: "scheduled",
    });

    const result = await detach(detachDeps(repos));

    expect(result.isErr() && result.error.message).toBe(
      "Lots can only be detached while the sale is draft",
    );
    expect(repos.lotRepo.clearSaleId).not.toHaveBeenCalled();
  });

  it("detaches nothing when the lot was scheduled or moved before the lock", async () => {
    const scheduled = loggingRepos({
      lotsInSale: [mkLot("a", "draft")],
      lockedLots: { a: mkLot("a", "scheduled") },
      saleStatusUnderLock: "draft",
    });
    const moved = loggingRepos({
      lotsInSale: [mkLot("a", "draft")],
      lockedLots: { a: mkLot("a", "draft", null) },
      saleStatusUnderLock: "draft",
    });

    const first = await detach(detachDeps(scheduled));
    const second = await detach(detachDeps(moved));

    expect(first.isErr() && first.error.message).toBe("Only draft lots can be moved between sales");
    expect(second.isErr() && second.error.status).toBe(404);
    expect(scheduled.lotRepo.clearSaleId).not.toHaveBeenCalled();
    expect(moved.lotRepo.clearSaleId).not.toHaveBeenCalled();
  });
});
