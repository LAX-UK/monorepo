import type { Database } from "@auction/db";
import type { Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { useSalePremiumForLots } from "./sale-lot-premium.js";
import type { SaleServiceDeps } from "./sale-types.js";

const SALE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const lot = (id: string): Lot =>
  ({
    id,
    saleId: SALE_ID,
    status: "scheduled",
    winnerId: null,
    buyerPremiumRate: "0.15",
  }) as unknown as Lot;

describe("putting lots back on the sale's premium", () => {
  it("locks the sale row before it locks and changes any lot", async () => {
    const calls: string[] = [];
    const lotRepo = {
      findBySaleId: vi.fn(async () => [lot("a"), lot("b")]),
      clearOwnPremiumOfUnopenedLots: vi.fn(async (_saleId: string, ids: readonly string[]) => {
        calls.push("lots.clear");
        return ids.map((lotId) => ({ lotId, previousRate: "0.15" }));
      }),
    };
    const saleRepo = {
      findById: vi.fn(async () => ({ id: SALE_ID, buyerPremiumRate: "0.25" }) as unknown as Sale),
      findByIdForUpdate: vi.fn(async () => {
        calls.push("sale.lock");
        return null;
      }),
    };
    const deps = {
      saleRepo,
      lotRepo,
      transactionRunner: {
        runInTransaction: <T>(fn: (tx: Database) => Promise<T>) => fn({} as Database),
      },
      repoFactory: { forTransaction: () => ({ lot: lotRepo, sale: saleRepo }) },
      domainEventSink: null,
    } as unknown as SaleServiceDeps;

    const result = await useSalePremiumForLots(deps, {
      actorUserId: "staff-1",
      userRole: "staff",
      userStaffRoles: ["cataloguer"],
      saleId: SALE_ID,
      lotIds: ["a", "b"],
    });

    expect(result.isOk() && result.value.updatedLotIds).toEqual(["a", "b"]);
    expect(calls).toEqual(["sale.lock", "lots.clear"]);
  });
});
