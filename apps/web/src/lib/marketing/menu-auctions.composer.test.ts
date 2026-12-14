import { hangSale } from "@/lib/hang/hang-fixtures";
import { saleListRow } from "@/lib/sale-list-row";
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
