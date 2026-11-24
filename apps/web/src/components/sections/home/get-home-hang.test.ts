import type { SaleListRow } from "@/lib/sale-list-row";
import type { Lot } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const fetchHomeLots = vi.fn<(params: Record<string, unknown>) => Promise<Lot[]>>();
vi.mock("@/components/sections/home/home-fetchers", () => ({
  fetchHomeLots: (params: Record<string, unknown>) => fetchHomeLots(params),
}));

import { getHomeHangSales } from "./get-home-hang";

const row = (id: string, status: "active" | "ended") =>
  ({ sale: { id, status }, lotCount: 180 }) as unknown as Pick<SaleListRow, "sale" | "lotCount">;

describe("getHomeHangSales", () => {
  beforeEach(() => fetchHomeLots.mockReset().mockResolvedValue([]));

  it("reads an ended sale dearest first, so a sale over 100 lots keeps its top prices", async () => {
    await getHomeHangSales(["old"], [row("old", "ended")]);
    expect(fetchHomeLots).toHaveBeenCalledWith({
      saleId: "old",
      limit: 100,
      status: "ended",
      sort: "hammerDesc",
    });
  });

  it("leaves an open sale in the API's default order", async () => {
    await getHomeHangSales(["live"], [row("live", "active")]);
    expect(fetchHomeLots).toHaveBeenCalledWith({ saleId: "live", limit: 100 });
  });
});
