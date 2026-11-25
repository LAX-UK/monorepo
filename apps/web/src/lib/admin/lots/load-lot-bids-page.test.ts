import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadAdminLotBidsPage } from "./load-lot-bids-page";

const { loadDetail, getBids, getUsers, getMaximums } = vi.hoisted(() => ({
  loadDetail: vi.fn(),
  getBids: vi.fn(),
  getUsers: vi.fn(),
  getMaximums: vi.fn(),
}));

vi.mock("@/lib/admin/load-lot-detail", () => ({
  loadAdminLotDetail: loadDetail,
}));

vi.mock("@/lib/data/http/lots.server", () => ({
  getServerLotBids: getBids,
}));

vi.mock("@/lib/data/http/lot-scheduled-maximums.server", () => ({
  getServerLotScheduledMaximums: getMaximums,
}));

vi.mock("@/lib/data/http/admin.server", () => ({
  getAdminUsersByIds: getUsers,
}));

describe("loadAdminLotBidsPage", () => {
  beforeEach(() => {
    loadDetail.mockReset();
    getBids.mockReset();
    getUsers.mockReset();
    getMaximums.mockReset();
    getMaximums.mockResolvedValue({ kind: "ok", rows: [] });

    loadDetail.mockResolvedValue({ auction: { id: "lot_1" } });
    getBids.mockResolvedValue([
      { id: "bid_1", bidderId: "user_1", amount: "100", placedAt: "2026-01-01T00:00:00Z" },
    ]);
    getUsers.mockResolvedValue([{ id: "user_1", name: "Bidder One", email: "bidder@example.com" }]);
  });

  it("builds bid table rows with resolved bidder labels", async () => {
    const result = await loadAdminLotBidsPage("lot_1");

    expect(result.lotId).toBe("lot_1");
    expect(result.capped).toBe(false);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.bidderLabel).toBe("Bidder One");
  });

  it("lists maximums left before the lot opens, highest first, with the bidder's name", async () => {
    getBids.mockResolvedValue([]);
    getUsers.mockResolvedValue([{ id: "user_2", name: "Early Bidder", email: "e@example.com" }]);
    getMaximums.mockResolvedValue({
      kind: "ok",
      rows: [
        {
          id: "max_low",
          lotId: "lot_1",
          userId: "user_2",
          buyerLegalEntityId: "acct",
          maxAmount: "500.00",
          placedAt: new Date("2026-11-24T10:00:00Z"),
        },
        {
          id: "max_high",
          lotId: "lot_1",
          userId: "user_2",
          buyerLegalEntityId: "acct",
          maxAmount: "9000.00",
          placedAt: new Date("2026-11-25T10:00:00Z"),
        },
      ],
    });

    const result = await loadAdminLotBidsPage("lot_1");

    expect(result.rows).toEqual([]);
    const section = result.scheduledMaximums;
    if (section.kind !== "ok") throw new Error("expected the maximums to load");
    expect(section.rows.map((row) => row.id)).toEqual(["max_high", "max_low"]);
    expect(section.rows[0]).toMatchObject({
      bidderLabel: "Early Bidder",
      maxAmount: "9000.00",
    });
    expect(getUsers).toHaveBeenCalledWith(["user_2"]);
  });

  it("keeps the bids and says why the maximums are missing: refused, or failed", async () => {
    for (const read of [{ kind: "forbidden" }, { kind: "error" }] as const) {
      getMaximums.mockResolvedValue(read);

      const result = await loadAdminLotBidsPage("lot_1");

      expect(result.rows).toHaveLength(1);
      expect(result.scheduledMaximums).toEqual(read);
    }
  });

  it("looks bidders up in batches of 50 so a long bid history still shows names", async () => {
    const bids = Array.from({ length: 60 }, (_, i) => ({
      id: `bid_${i}`,
      bidderId: `user-seed-${i}`,
      amount: String(100 + i),
      placedAt: "2026-01-01T00:00:00Z",
      createdAt: new Date("2026-01-01T00:00:00Z"),
    }));
    getBids.mockResolvedValue(bids);
    getUsers.mockImplementation(async (ids: string[]) =>
      ids.map((id) => ({ id, name: `Name ${id}`, email: `${id}@example.com` })),
    );

    const result = await loadAdminLotBidsPage("lot_1");

    expect(getUsers).toHaveBeenCalledTimes(2);
    expect(getUsers.mock.calls[0]?.[0]).toHaveLength(50);
    expect(getUsers.mock.calls[1]?.[0]).toHaveLength(10);
    expect(result.rows.every((row) => row.bidderLabel.startsWith("Name "))).toBe(true);
  });

  it("returns empty rows when bids fail", async () => {
    getBids.mockRejectedValue(new Error("network"));

    const result = await loadAdminLotBidsPage("lot_1");

    expect(result.rows).toEqual([]);
    expect(result.capped).toBe(false);
  });
});
