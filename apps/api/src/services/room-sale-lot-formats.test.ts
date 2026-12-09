import type { Database } from "@auction/db";
import type {
  IBidRepository,
  ILotRepository,
  ISaleRepository,
  IWatchlistRepository,
} from "@auction/persistence/interfaces";
import type { CreateLotInput, Lot, Sale, SaleDeliveryMode } from "@auction/types";
import { ROOM_SALE_HAMMER_ONLY_MESSAGE } from "@auction/validators";
import { describe, expect, it, vi } from "vitest";
import { LotError } from "../lib/errors.js";
import { transactionRunnerFromDb } from "../test/transaction-runner-from-db.js";
import { LotService } from "./lot.service.js";
import { SaleService } from "./sale.service.js";

const categoryId = "00000000-0000-4000-8000-0000000000c0";
const saleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const lotId = "00000000-0000-4000-8000-000000000001";
const start = new Date(Date.now() + 86_400_000 * 2);
const end = new Date(Date.now() + 86_400_000 * 3);

function mkSale(deliveryMode: SaleDeliveryMode, overrides: Partial<Sale> = {}): Sale {
  return {
    id: saleId,
    title: "Sale",
    deliveryMode,
    status: "draft",
    timeZone: "Europe/London",
    startTime: new Date(Date.now() + 86_400_000),
    endTime: new Date(Date.now() + 86_400_000 * 8),
    createdByLegalEntityId: "le-1",
    ...overrides,
  } as Sale;
}

function mkLot(overrides: Partial<Lot> = {}): Lot {
  return {
    id: lotId,
    saleId: null,
    lotNumber: null,
    title: "Lot",
    categoryId,
    auctionType: "english",
    startingPrice: "1",
    status: "draft",
    startTime: start,
    endTime: end,
    ...overrides,
  } as Lot;
}

const createInput: CreateLotInput = {
  title: "T",
  categoryId,
  auctionType: "buy_it_now",
  startingPrice: "1",
  startTime: start,
  endTime: end,
  saleId,
  sellerLegalEntityId: "ent-1",
};

function lotService(sale: Sale, lotRepo: Partial<ILotRepository>) {
  const saleRepo = { findById: vi.fn().mockResolvedValue(sale) } as unknown as ISaleRepository;
  return new LotService({
    lotRepo: lotRepo as ILotRepository,
    saleRepo,
    bids: {} as IBidRepository,
    watchlist: {} as IWatchlistRepository,
    jobScheduler: null,
    lotNotifications: null,
  });
}

function saleService(sale: Sale, lotRepo: Partial<ILotRepository>, saleRepo: object = {}) {
  return new SaleService({
    saleRepo: {
      findById: vi.fn().mockResolvedValue(sale),
      ...saleRepo,
    } as unknown as ISaleRepository,
    lotRepo: lotRepo as ILotRepository,
    jobScheduler: null,
    resolvePlatformCatalogLegalEntityId: async () => "le-1",
    salePublishService: {} as never,
  } as never);
}

function expectRefusal(error: Error) {
  expect(error).toBeInstanceOf(LotError);
  expect(error.message).toBe(ROOM_SALE_HAMMER_ONLY_MESSAGE);
  expect((error as LotError).status).toBe(422);
}

describe("room sales take no Buy now or Dutch lots", () => {
  describe("creating a lot", () => {
    it.each(["onsite", "hybrid"] as const)("refuses a Buy now lot in a %s sale", async (mode) => {
      const create = vi.fn();
      const r = await lotService(mkSale(mode), { create }).create("seller-1", createInput);
      expect(r.isErr()).toBe(true);
      if (r.isErr()) expectRefusal(r.error);
      expect(create).not.toHaveBeenCalled();
    });

    it("refuses a Dutch lot in a hybrid sale", async () => {
      const create = vi.fn();
      const r = await lotService(mkSale("hybrid"), { create }).create("seller-1", {
        ...createInput,
        auctionType: "dutch",
      });
      expect(r.isErr()).toBe(true);
      expect(create).not.toHaveBeenCalled();
    });

    it("accepts an English lot in a hybrid sale and a Buy now lot in an online sale", async () => {
      for (const [mode, auctionType] of [
        ["hybrid", "english"],
        ["online", "buy_it_now"],
      ] as const) {
        const create = vi.fn().mockResolvedValue(mkLot({ saleId, auctionType }));
        const r = await lotService(mkSale(mode), {
          create,
          findBySaleId: vi.fn().mockResolvedValue([]),
        }).create("seller-1", { ...createInput, auctionType });
        expect(r.isOk()).toBe(true);
        expect(create).toHaveBeenCalledTimes(1);
      }
    });
  });

  describe("editing a lot", () => {
    it("refuses changing a lot in a hybrid sale to Buy now", async () => {
      const lot = mkLot({ saleId });
      const update = vi.fn();
      const r = await lotService(mkSale("hybrid"), {
        findById: vi.fn().mockResolvedValue(lot),
        findBySaleId: vi.fn().mockResolvedValue([lot]),
        update,
      }).update("staff", lotId, { auctionType: "buy_it_now" }, ["administrator"]);
      expect(r.isErr()).toBe(true);
      if (r.isErr()) expectRefusal(r.error);
      expect(update).not.toHaveBeenCalled();
    });

    it("saves an unrelated edit of a lot that is already in the wrong format", async () => {
      const lot = mkLot({ saleId, auctionType: "buy_it_now" });
      const update = vi.fn().mockResolvedValue({ ...lot, title: "Renamed" });
      const r = await lotService(mkSale("hybrid"), {
        findById: vi.fn().mockResolvedValue(lot),
        findBySaleId: vi.fn().mockResolvedValue([lot]),
        update,
      }).update("staff", lotId, { title: "Renamed", auctionType: "buy_it_now", saleId }, [
        "administrator",
      ]);
      expect(r.isOk()).toBe(true);
      expect(update).toHaveBeenCalled();
    });

    it("re-checks a type change under the sale lock, so a concurrent mode switch is caught", async () => {
      const lot = mkLot({ saleId });
      const order: string[] = [];
      const txSale = {
        findByIdForUpdate: vi.fn(async () => {
          order.push("lock");
          return mkSale("hybrid");
        }),
        findById: vi.fn(async () => {
          order.push("check");
          return mkSale("hybrid");
        }),
      };
      const txLot = { findByIdForUpdate: vi.fn().mockResolvedValue(lot), update: vi.fn() };
      const db = {
        transaction: vi.fn(async (fn: (tx: Database) => Promise<unknown>) => fn({} as Database)),
      } as unknown as Database;
      const svc = new LotService({
        lotRepo: {
          findById: vi.fn().mockResolvedValue(lot),
          findBySaleId: vi.fn().mockResolvedValue([lot]),
        } as unknown as ILotRepository,
        // Read before the lock: the sale still looks online.
        saleRepo: {
          findById: vi.fn().mockResolvedValue(mkSale("online")),
        } as unknown as ISaleRepository,
        bids: {} as IBidRepository,
        watchlist: {} as IWatchlistRepository,
        jobScheduler: null,
        lotNotifications: null,
        transactionRunner: transactionRunnerFromDb(db),
        repoFactory: { forTransaction: () => ({ sale: txSale, lot: txLot }) } as never,
      });
      const r = await svc.update("staff", lotId, { auctionType: "buy_it_now" }, ["administrator"]);
      expect(r.isErr()).toBe(true);
      if (r.isErr()) expectRefusal(r.error);
      expect(order).toEqual(["lock", "check"]);
      expect(txLot.update).not.toHaveBeenCalled();
    });

    it("refuses moving a Dutch lot into an onsite sale", async () => {
      const lot = mkLot({ auctionType: "dutch" });
      const update = vi.fn();
      const r = await lotService(mkSale("onsite"), {
        findById: vi.fn().mockResolvedValue(lot),
        findBySaleId: vi.fn().mockResolvedValue([]),
        update,
      }).update("staff", lotId, { saleId }, ["administrator"]);
      expect(r.isErr()).toBe(true);
      if (r.isErr()) expectRefusal(r.error);
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe("sale membership", () => {
    it("refuses attaching a Buy now lot to a hybrid sale", async () => {
      const lot = mkLot({ auctionType: "buy_it_now" });
      const update = vi.fn();
      const r = await saleService(mkSale("hybrid"), {
        findById: vi.fn().mockResolvedValue(lot),
        findBySaleId: vi.fn().mockResolvedValue([]),
        update,
      }).attachExistingLot("staff", saleId, lotId, ["administrator"]);
      expect(r.isErr()).toBe(true);
      if (r.isErr()) expectRefusal(r.error);
      expect(update).not.toHaveBeenCalled();
    });

    it("refuses adding a Dutch lot to a hybrid sale", async () => {
      const create = vi.fn();
      const r = await saleService(mkSale("hybrid"), {
        create,
        findBySaleId: vi.fn().mockResolvedValue([]),
      }).addLot(
        "staff",
        saleId,
        {
          sellerId: "seller-1",
          title: "T",
          categoryId,
          categoryIds: [categoryId],
          auctionType: "dutch",
          startingPrice: "1",
          startTime: start,
          endTime: end,
        },
        ["administrator"],
      );
      expect(r.isErr()).toBe(true);
      expect(create).not.toHaveBeenCalled();
    });

    it("refuses creating a room sale with a Buy now lot, before anything is saved", async () => {
      const saleCreate = vi.fn();
      const svc = saleService(mkSale("hybrid"), {}, { create: saleCreate });
      await expect(
        svc.create("admin-1", {
          title: "Evening",
          deliveryMode: "hybrid",
          startTime: start,
          endTime: end,
          lots: [
            {
              sellerId: "seller-1",
              title: "T",
              categoryId,
              categoryIds: [categoryId],
              auctionType: "buy_it_now",
              startingPrice: "1",
              startTime: start,
              endTime: end,
            },
          ],
        } as never),
      ).rejects.toThrow(LotError);
      expect(saleCreate).not.toHaveBeenCalled();
    });

    it("treats an omitted delivery mode as onsite when creating a sale with lots", async () => {
      const saleCreate = vi.fn();
      const svc = saleService(mkSale("onsite"), {}, { create: saleCreate });
      await expect(
        svc.create("admin-1", {
          title: "Evening",
          startTime: start,
          endTime: end,
          lots: [
            {
              sellerId: "seller-1",
              title: "T",
              categoryId,
              categoryIds: [categoryId],
              auctionType: "dutch",
              startingPrice: "1",
              startTime: start,
              endTime: end,
            },
          ],
        } as never),
      ).rejects.toMatchObject({ status: 422, message: ROOM_SALE_HAMMER_ONLY_MESSAGE });
      expect(saleCreate).not.toHaveBeenCalled();
    });
  });

  describe("changing a sale's delivery mode", () => {
    const heldLots = [
      mkLot({ id: "l1", saleId, auctionType: "buy_it_now" }),
      mkLot({ id: "l2", saleId, auctionType: "dutch" }),
      mkLot({ id: "l3", saleId, auctionType: "english" }),
    ];

    it("refuses a switch to hybrid while the sale holds Buy now or Dutch lots, naming the count", async () => {
      const update = vi.fn();
      const r = await saleService(
        mkSale("online"),
        { findBySaleId: vi.fn().mockResolvedValue(heldLots) },
        { update },
      ).updateDraft("staff", saleId, { deliveryMode: "hybrid" }, ["administrator"]);
      expect(r.isErr()).toBe(true);
      if (r.isErr()) expect(r.error.message).toContain("2 lots are Buy now or Dutch.");
      expect(update).not.toHaveBeenCalled();
    });

    it("does not count cancelled, voided or ended lots", async () => {
      const closed = [
        mkLot({ id: "c1", saleId, auctionType: "buy_it_now", status: "cancelled" }),
        mkLot({ id: "c2", saleId, auctionType: "dutch", status: "voided" }),
        mkLot({ id: "c3", saleId, auctionType: "dutch", status: "ended" }),
      ];
      const update = vi.fn().mockResolvedValue(mkSale("hybrid"));
      const r = await saleService(
        mkSale("online"),
        { findBySaleId: vi.fn().mockResolvedValue(closed), update: vi.fn() },
        { update },
      ).updateDraft("staff", saleId, { deliveryMode: "hybrid" }, ["administrator"]);
      expect(r.isOk()).toBe(true);
    });

    it("refuses with a 422 and the singular wording for one lot", async () => {
      const r = await saleService(
        mkSale("online"),
        { findBySaleId: vi.fn().mockResolvedValue([heldLots[0]]) },
        { update: vi.fn() },
      ).updateDraft("staff", saleId, { deliveryMode: "onsite" }, ["administrator"]);
      expect(r.isErr()).toBe(true);
      if (r.isErr()) {
        expect((r.error as LotError).status).toBe(422);
        expect(r.error.message).toContain("1 lot is Buy now or Dutch.");
      }
    });

    it("locks the sale before reading its lots inside the update transaction", async () => {
      const findByIdForUpdate = vi.fn().mockResolvedValue(mkSale("online"));
      const findBySaleId = vi.fn().mockResolvedValue(heldLots);
      const saleRepo = {
        findById: vi.fn().mockResolvedValue(mkSale("online")),
        findByIdForUpdate,
        update: vi.fn(),
      } as unknown as ISaleRepository;
      const lotRepo = { findBySaleId, update: vi.fn() } as unknown as ILotRepository;
      const db = {
        transaction: vi.fn(async (fn: (tx: Database) => Promise<unknown>) => fn({} as Database)),
      } as unknown as Database;
      const svc = new SaleService({
        saleRepo,
        lotRepo,
        jobScheduler: null,
        resolvePlatformCatalogLegalEntityId: async () => "le-1",
        salePublishService: {} as never,
        transactionRunner: transactionRunnerFromDb(db),
        repoFactory: {
          forTransaction: () => ({ sale: saleRepo, lot: lotRepo }),
        } as never,
      } as never);
      const r = await svc.updateDraft("staff", saleId, { deliveryMode: "hybrid" }, [
        "administrator",
      ]);
      expect(r.isErr()).toBe(true);
      const lockedAt = findByIdForUpdate.mock.invocationCallOrder[0] as number;
      expect(Math.max(...findBySaleId.mock.invocationCallOrder)).toBeGreaterThan(lockedAt);
    });

    it("allows the switch when every lot sells at the hammer", async () => {
      const update = vi.fn().mockResolvedValue(mkSale("hybrid"));
      const r = await saleService(
        mkSale("online"),
        { findBySaleId: vi.fn().mockResolvedValue([heldLots[2]]), update: vi.fn() },
        { update },
      ).updateDraft("staff", saleId, { deliveryMode: "hybrid" }, ["administrator"]);
      expect(r.isOk()).toBe(true);
    });
  });
});
