import { hangSale } from "@/lib/hang/hang-fixtures";
import { saleListRow } from "@/lib/sale-list-row";
import { describe, expect, it, vi } from "vitest";
import {
  type MenuResultsSalesReader,
  RESULTS_MENU_SALES_QUERY,
  composeMenuResults,
} from "./menu-results.composer";

const now = new Date("2026-12-14T12:00:00.000Z");
const options = { now: () => now };
const noDepartments = async () => new Map<string, string>();
const ended = new Date("2026-12-10T18:00:00.000Z");
const row = {
  ...saleListRow(hangSale({ id: "s", status: "ended", endTime: ended }), []),
  resultsSummary: {
    state: "final" as const,
    lotCount: 50,
    soldCount: 40,
    currency: "GBP",
    totalWithPremium: "50000.00",
    topLot: { lotId: "l1", priceWithPremium: "8750.00" },
    topLots: [],
    soldAtLaxAuctions: false,
    endedAt: ended.toISOString(),
  },
};

describe("composeMenuResults", () => {
  it("reads the latest ended sales, newest close first, once", async () => {
    const read = vi.fn<MenuResultsSalesReader>(async () => [row]);
    const result = await composeMenuResults(read, noDepartments, options);
    expect(result?.tiles.map((t) => t.id)).toEqual(["s"]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(RESULTS_MENU_SALES_QUERY);
    expect(RESULTS_MENU_SALES_QUERY).toMatchObject({ status: "ended", sort: "endDesc", limit: 18 });
  });

  it("is null when there are no results yet", async () => {
    expect(await composeMenuResults(async () => [], noDepartments, options)).toBeNull();
  });

  it("is null when the read fails", async () => {
    const read: MenuResultsSalesReader = async () => {
      throw new Error("down");
    };
    expect(await composeMenuResults(read, noDepartments, options)).toBeNull();
  });

  it("still draws tiles when the department read fails", async () => {
    const departments = async () => {
      throw new Error("down");
    };
    const result = await composeMenuResults(async () => [row], departments, options);
    expect(result?.tiles).toHaveLength(1);
  });

  it("is null after the timeout, leaving the read to finish", async () => {
    const read: MenuResultsSalesReader = () => new Promise(() => {});
    const result = await composeMenuResults(read, noDepartments, { ...options, timeoutMs: 20 });
    expect(result).toBeNull();
  });
});
