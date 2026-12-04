import type { Database } from "@auction/db";
import type { Lot, Sale } from "@auction/types";
import type { CreateNestedLotForSaleInput } from "@auction/validators";
import { describe, expect, it, vi } from "vitest";
import { addLotToSale } from "./sale-lot-membership.js";
import {
  type PublishReadinessBundle,
  scheduleSaleLotsForPublish,
} from "./sale-publish.pipeline.js";
import type { SaleServiceDeps } from "./sale-types.js";

vi.mock("../../lib/publish-single-lot.js", () => ({
  publishSingleLot: vi.fn(async ({ lot }: { lot: Lot }) => ({
    isErr: () => false,
    isOk: () => true,
    value: lot,
  })),
}));

const SALE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const saleStart = new Date(Date.now() + 43_200_000);
const saleEnd = new Date(Date.now() + 604_800_000);

const mkSale = (status: Sale["status"]): Sale =>
  ({
    id: SALE_ID,
    status,
    deliveryMode: "online",
    allowOnlineBidsBeforeGoLive: false,
    startTime: saleStart,
    endTime: saleEnd,
    timeZone: "Europe/London",
  }) as unknown as Sale;

const mkLot = (id: string, overrides: Partial<Lot> = {}): Lot =>
  ({
    id,
    saleId: SALE_ID,
    lotNumber: null,
    status: "draft",
    startTime: new Date(Date.now() + 86_400_000),
    endTime: new Date(Date.now() + 172_800_000),
    images: [],
    ...overrides,
  }) as Lot;

/** Transactions run one at a time, as the sale row lock makes them. */
function serialRunner() {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    runInTransaction: <T>(fn: (tx: Database) => Promise<T>): Promise<T> => {
      const run = queue.then(() => fn({} as Database));
      queue = run.catch(() => undefined);
      return run;
    },
  };
}

describe("adding a lot to a live sale", () => {
  it("numbers two simultaneous additions differently, after the lots already there", async () => {
    const store = new Map<string, Lot>([["existing", mkLot("existing", { lotNumber: 7 })]]);
    let created = 0;
    const calls: string[] = [];
    const lotRepo = {
      findBySaleId: vi.fn(async () => [...store.values()]),
      create: vi.fn(async (fields: Partial<Lot>) => {
        calls.push("lot.create");
        await Promise.resolve();
        const lot = mkLot(`new-${++created}`, fields);
        store.set(lot.id, lot);
        return lot;
      }),
    };
    const saleRepo = {
      findById: vi.fn(async () => mkSale("scheduled")),
      findByIdForUpdate: vi.fn(async () => {
        calls.push("sale.lock");
        return mkSale("scheduled");
      }),
    };
    const deps = {
      saleRepo,
      lotRepo,
      transactionRunner: serialRunner(),
      lotLifecycleRecording: { recordCreated: vi.fn(async () => undefined) },
      repoFactory: { forTransaction: () => ({ lot: lotRepo, sale: saleRepo }) },
      englishOnlyAuctions: false,
      jobScheduler: null,
    } as unknown as SaleServiceDeps;
    const row = {
      sellerId: "seller",
      title: "Added",
      auctionType: "english",
      startTime: new Date(Date.now() + 86_400_000),
      endTime: new Date(Date.now() + 172_800_000),
    } as unknown as CreateNestedLotForSaleInput;

    const [first, second] = await Promise.all([
      addLotToSale(deps, "staff", SALE_ID, row, ["cataloguer"]),
      addLotToSale(deps, "staff", SALE_ID, row, ["cataloguer"]),
    ]);

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    const numbers = [...store.values()].map((l) => l.lotNumber).sort();
    expect(numbers).toEqual([7, 8, 9]);
    expect(calls.slice(0, 2)).toEqual(["sale.lock", "lot.create"]);
  });
});

describe("publishing a sale while a lot is attached", () => {
  const bundle = (lots: Lot[]) =>
    ({
      sale: mkSale("draft"),
      lots,
      caps: { inheritsLotTiming: false },
    }) as unknown as PublishReadinessBundle;

  function setup(
    committedLots: Lot[],
    saleStatus: Sale["status"] = "draft",
    unschedulable: string[] = [],
  ) {
    const calls: string[] = [];
    const lotRepo = {
      findBySaleId: vi.fn(async () => committedLots),
      findById: vi.fn(async (id: string) => committedLots.find((l) => l.id === id) ?? null),
      schedulePublishedLot: vi.fn(async (id: string) => {
        calls.push(`lot.schedule:${id}`);
        return !unschedulable.includes(id);
      }),
      update: vi.fn(),
    };
    const saleRepo = {
      findByIdForUpdate: vi.fn(async () => {
        calls.push("sale.lock");
        return mkSale(saleStatus);
      }),
      updateStatus: vi.fn(async () => {
        calls.push("sale.status");
      }),
    };
    const deps = {
      lotRepo,
      saleRepo,
      transactionRunner: serialRunner(),
      lotLifecycleRecording: { recordPublished: vi.fn(async () => undefined) },
      repoFactory: { forTransaction: () => ({ lot: lotRepo, sale: saleRepo }) },
    } as unknown as SaleServiceDeps;
    return { deps, lotRepo, saleRepo, calls };
  }

  it("refuses, and schedules nothing, when a lot was attached after the lots were checked", async () => {
    const checked = [mkLot("a")];
    const { deps, lotRepo, saleRepo } = setup([mkLot("a"), mkLot("attached-later")]);

    const result = await scheduleSaleLotsForPublish(deps, SALE_ID, "staff-1", bundle(checked));

    expect(result.isErr() && result.error.status).toBe(409);
    expect(result.isErr() && result.error.code).toBe("sale_lots_changed");
    expect(saleRepo.updateStatus).not.toHaveBeenCalled();
    expect(lotRepo.schedulePublishedLot).not.toHaveBeenCalled();
  });

  it("refuses when a checked lot was taken out of the sale", async () => {
    const { deps, saleRepo } = setup([mkLot("a")]);

    const result = await scheduleSaleLotsForPublish(
      deps,
      SALE_ID,
      "staff-1",
      bundle([mkLot("a"), mkLot("b")]),
    );

    expect(result.isErr() && result.error.code).toBe("sale_lots_changed");
    expect(saleRepo.updateStatus).not.toHaveBeenCalled();
  });

  it("refuses when the sale was published already", async () => {
    const { deps, lotRepo } = setup([mkLot("a")], "scheduled");

    const result = await scheduleSaleLotsForPublish(deps, SALE_ID, "staff-1", bundle([mkLot("a")]));

    expect(result.isErr() && result.error.message).toBe("Only draft sales can be published");
    expect(lotRepo.schedulePublishedLot).not.toHaveBeenCalled();
  });

  it("fails the publish when a lot is no longer a draft lot of this sale at the moment it is scheduled", async () => {
    const { deps } = setup([mkLot("a"), mkLot("b")], "draft", ["b"]);

    const result = await scheduleSaleLotsForPublish(
      deps,
      SALE_ID,
      "staff-1",
      bundle([mkLot("a"), mkLot("b")]),
    );

    expect(result.isErr() && result.error.code).toBe("sale_lots_changed");
    expect(result.isErr() && result.error.status).toBe(409);
  });

  it("takes the sale lock before it touches any lot, then schedules the lots it checked", async () => {
    const { deps, calls } = setup([mkLot("a"), mkLot("b")]);

    const result = await scheduleSaleLotsForPublish(
      deps,
      SALE_ID,
      "staff-1",
      bundle([mkLot("a"), mkLot("b")]),
    );

    expect(result.isOk()).toBe(true);
    expect(calls).toEqual(["sale.lock", "sale.status", "lot.schedule:a", "lot.schedule:b"]);
  });
});
