import type { Database } from "@auction/db";
import type { Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { LotError } from "../../lib/errors.js";
import { attachExistingLotToSale } from "./sale-lot-membership.js";
import type { SaleServiceDeps } from "./sale-types.js";

const SALE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const saleStart = new Date(Date.now() + 43_200_000);
const saleEnd = new Date(Date.now() + 604_800_000);
const lotStart = new Date(Date.now() + 86_400_000);
const lotEnd = new Date(Date.now() + 172_800_000);

function mkSale(overrides: Partial<Sale> = {}): Sale {
  return {
    id: SALE_ID,
    title: "Sale",
    status: "draft",
    deliveryMode: "online",
    allowOnlineBidsBeforeGoLive: false,
    startTime: saleStart,
    endTime: saleEnd,
    timeZone: "Europe/London",
    buyerPremiumRate: "0.25",
    coverImages: [],
    ...overrides,
  } as Sale;
}

function mkLot(id: string, overrides: Partial<Lot> = {}): Lot {
  return {
    id,
    saleId: null,
    lotNumber: null,
    status: "draft",
    startTime: lotStart,
    endTime: lotEnd,
    images: [],
    ...overrides,
  } as Lot;
}

/** In-memory lots and one sale; transactions run one at a time, as the sale row lock makes them. */
function setup(sale: Sale | null, lots: Lot[]) {
  const store = new Map(lots.map((l) => [l.id, l]));
  const lotRepo = {
    findById: vi.fn(async (id: string) => store.get(id) ?? null),
    findByIdForUpdate: vi.fn(async (id: string) => store.get(id) ?? null),
    findBySaleId: vi.fn(async (saleId: string) =>
      [...store.values()].filter((l) => l.saleId === saleId),
    ),
    update: vi.fn(async (id: string, patch: Partial<Lot>) => {
      // Yield so an unserialised second attach would read the stale numbers.
      await Promise.resolve();
      const next = { ...store.get(id), ...patch } as Lot;
      store.set(id, next);
      return next;
    }),
  };
  const saleRepo = {
    findById: vi.fn(async () => sale),
    findByIdForUpdate: vi.fn(async () => sale),
  };
  let queue: Promise<unknown> = Promise.resolve();
  const transactionRunner = {
    runInTransaction: <T>(fn: (tx: Database) => Promise<T>): Promise<T> => {
      const run = queue.then(() => fn({} as Database));
      queue = run.catch(() => undefined);
      return run;
    },
  };
  const recordAttached = vi.fn(async () => undefined);
  const deps = {
    saleRepo,
    lotRepo,
    transactionRunner,
    lotLifecycleRecording: { recordAttached },
    repoFactory: {
      forTransaction: () => ({ lot: lotRepo, sale: saleRepo }),
    },
  } as unknown as SaleServiceDeps;
  return { deps, store, recordAttached, lotRepo, saleRepo };
}

const attach = (deps: SaleServiceDeps, lotId: string) =>
  attachExistingLotToSale(deps, "staff", SALE_ID, lotId, ["cataloguer"]);

describe("attachExistingLotToSale", () => {
  it("numbers the lot after the lots already in the sale", async () => {
    const { deps, recordAttached } = setup(mkSale(), [
      mkLot("in-sale", { saleId: SALE_ID, lotNumber: 4 }),
      mkLot("new"),
    ]);

    const result = await attach(deps, "new");

    expect(result.isOk() && result.value.lotNumber).toBe(5);
    expect(recordAttached).toHaveBeenCalledTimes(1);
  });

  it("takes the sale lock before the lot lock", async () => {
    const { deps, saleRepo, lotRepo } = setup(mkSale(), [mkLot("a")]);

    await attach(deps, "a");

    const saleOrder = saleRepo.findByIdForUpdate.mock.invocationCallOrder[0] ?? 0;
    const lotOrder = lotRepo.findByIdForUpdate.mock.invocationCallOrder[0] ?? 0;
    expect(saleOrder).toBeGreaterThan(0);
    expect(saleOrder).toBeLessThan(lotOrder);
  });

  it("gives two simultaneous attaches to one sale different numbers", async () => {
    const { deps, store } = setup(mkSale(), [mkLot("a"), mkLot("b")]);

    const [first, second] = await Promise.all([attach(deps, "a"), attach(deps, "b")]);

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    const numbers = [store.get("a")?.lotNumber, store.get("b")?.lotNumber].sort();
    expect(numbers).toEqual([1, 2]);
  });

  it("lets only one of two simultaneous attaches of the same lot win", async () => {
    const { deps, store } = setup(mkSale(), [mkLot("a")]);

    const results = await Promise.all([attach(deps, "a"), attach(deps, "a")]);

    expect(results.filter((r) => r.isOk())).toHaveLength(1);
    const failed = results.find((r) => r.isErr());
    expect(failed?.isErr() && failed.error.message).toBe("Lot already belongs to a sale");
    expect(store.get("a")?.lotNumber).toBe(1);
  });

  it("re-checks the sale under the lock and refuses once it is no longer a draft", async () => {
    const { deps, lotRepo } = setup(mkSale({ status: "scheduled" }), [mkLot("a")]);

    const result = await attach(deps, "a");

    expect(result.isErr() && result.error.message).toBe(
      "Lots can only be attached while the sale is draft",
    );
    expect(lotRepo.update).not.toHaveBeenCalled();
  });

  it("reports a missing sale", async () => {
    const { deps } = setup(null, [mkLot("a")]);

    const result = await attach(deps, "a");

    expect(result.isErr() && result.error).toBeInstanceOf(LotError);
    expect(result.isErr() && result.error.status).toBe(404);
  });
});
