import { hangSale } from "@/lib/hang/hang-fixtures";
import { type SaleListRow, saleListRow } from "@/lib/sale-list-row";
import { describe, expect, it, vi } from "vitest";
import {
  ENDED_MENU_SALES_QUERY,
  type MenuSalesReader,
  OPEN_MENU_SALES_QUERY,
  composeMenuAuctions,
} from "./menu-auctions.composer";

const now = new Date("2026-12-14T12:00:00.000Z");
const options = { now: () => now };
const noDepartments = async () => new Map<string, string>();
const upcoming = saleListRow(
  hangSale({
    id: "s",
    status: "scheduled",
    startTime: new Date("2026-12-16T12:00:00.000Z"),
    endTime: new Date("2026-12-18T12:00:00.000Z"),
  }),
  [],
);

describe("composeMenuAuctions", () => {
  it("reads open sales soonest first, and does not read ended sales when it has tiles", async () => {
    const read = vi.fn<MenuSalesReader>(async () => [upcoming]);
    const result = await composeMenuAuctions(read, noDepartments, options);
    expect(result?.tiles.map((t) => t.id)).toEqual(["s"]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(OPEN_MENU_SALES_QUERY);
    expect(OPEN_MENU_SALES_QUERY).toMatchObject({
      statuses: ["active", "scheduled"],
      sort: "startAsc",
      limit: 18,
    });
  });

  it("reads ended sales only when nothing is open", async () => {
    const read = vi.fn<MenuSalesReader>(async () => []);
    expect(await composeMenuAuctions(read, noDepartments, options)).toBeNull();
    expect(read).toHaveBeenLastCalledWith(ENDED_MENU_SALES_QUERY);
  });

  it("builds results from open and ended rows together when nothing is live or coming up", async () => {
    const final = (row: SaleListRow, endedAgo: number): SaleListRow => ({
      ...row,
      resultsSummary: {
        state: "final",
        lotCount: 50,
        soldCount: 40,
        currency: "GBP",
        totalWithPremium: "50000.00",
        topLot: { lotId: "l1", priceWithPremium: "8750.00" },
        topLots: [],
        soldAtLaxAuctions: true,
        endedAt: new Date(now.getTime() - endedAgo).toISOString(),
      },
    });
    const day = 24 * 3_600_000;
    // Bidding has closed at ATG, but its state is still live: the open read returns it.
    const atgClosed = final(
      saleListRow(
        hangSale({
          id: "atg",
          status: "draft",
          sellingPlatform: "atg",
          atgDistribution: "public_marketplace",
          atgAuctionState: "live",
          atgBiddingClosed: true,
          startTime: new Date(now.getTime() - 5 * day),
          endTime: new Date(now.getTime() - day),
        }),
        [],
      ),
      day,
    );
    const ended = [2, 3, 4, 5, 6].map((n) =>
      final(
        saleListRow(
          hangSale({
            id: `e${n}`,
            status: "ended",
            startTime: new Date(now.getTime() - (n + 2) * day),
            endTime: new Date(now.getTime() - n * day),
          }),
          [],
        ),
        n * day,
      ),
    );
    // The ended read also lists the ATG sale (as an ended row would), which must not repeat.
    const read = vi.fn<MenuSalesReader>(async (query) =>
      query === OPEN_MENU_SALES_QUERY ? [atgClosed] : [...ended, atgClosed],
    );
    const result = await composeMenuAuctions(read, noDepartments, options);
    expect(result?.kind).toBe("results");
    expect(result?.tiles.map((t) => t.id)).toEqual(["atg", "e2", "e3", "e4", "e5", "e6"]);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("returns none when a read throws, and still builds tiles when departments fail", async () => {
    const down: MenuSalesReader = async () => {
      throw new Error("down");
    };
    expect(await composeMenuAuctions(down, noDepartments, options)).toBeNull();
    const result = await composeMenuAuctions(
      async () => [upcoming],
      async () => {
        throw new Error("down");
      },
      options,
    );
    expect(result?.tiles).toHaveLength(1);
  });

  it("returns none after the timeout", async () => {
    const slow: MenuSalesReader = () => new Promise(() => {});
    expect(await composeMenuAuctions(slow, noDepartments, { ...options, timeoutMs: 5 })).toBeNull();
  });
});
