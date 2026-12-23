import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadAdminLotBidsPage } from "./load-lot-bids-page";

const { loadDetail, getBids, getMaximums, getSession } = vi.hoisted(() => ({
  loadDetail: vi.fn(),
  getBids: vi.fn(),
  getMaximums: vi.fn(),
  getSession: vi.fn(),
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

vi.mock("@/lib/data/http/session.server", () => ({
  getServerSessionUser: getSession,
}));

const salesManager = { role: "staff", staffRoles: ["sales_manager"] };
const administrator = { role: "staff", staffRoles: ["administrator"] };

describe("loadAdminLotBidsPage", () => {
  beforeEach(() => {
    loadDetail.mockReset();
    getBids.mockReset();
    getMaximums.mockReset();
    getSession.mockReset();
    getMaximums.mockResolvedValue({ kind: "ok", rows: [] });
    getSession.mockResolvedValue(administrator);

    loadDetail.mockResolvedValue({ auction: { id: "lot_1" } });
    getBids.mockResolvedValue([
      {
        id: "bid_1",
        bidderId: "user_1",
        bidderName: "Bidder One",
        amount: "100",
        createdAt: new Date("2026-01-01T00:00:00Z"),
      },
    ]);
  });

  it("builds bid table rows with the bidder names the API returned", async () => {
    const result = await loadAdminLotBidsPage("lot_1");

    expect(result.lotId).toBe("lot_1");
    expect(result.capped).toBe(false);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.bidderLabel).toBe("Bidder One");
  });

  it("names bidders for a sales manager, who cannot open Clients, as plain text", async () => {
    getSession.mockResolvedValue(salesManager);
    getMaximums.mockResolvedValue({
      kind: "ok",
      rows: [
        {
          id: "max_1",
          lotId: "lot_1",
          userId: "user_2",
          bidderName: "Early Bidder",
          buyerLegalEntityId: "acct",
          maxAmount: "500.00",
          placedAt: new Date("2026-11-24T10:00:00Z"),
        },
      ],
    });

    const result = await loadAdminLotBidsPage("lot_1");

    expect(result.rows[0]).toMatchObject({ bidderLabel: "Bidder One", clientHref: null });
    if (result.scheduledMaximums.kind !== "ok") throw new Error("expected the maximums to load");
    expect(result.scheduledMaximums.rows[0]).toMatchObject({
      bidderLabel: "Early Bidder",
      clientHref: null,
    });
  });

  it("links the client record for staff who can open Clients", async () => {
    const result = await loadAdminLotBidsPage("lot_1");

    expect(result.rows[0]?.clientHref).toBe("/admin/clients/user_1");
  });

  it("lists maximums left before the lot opens, highest first, with the bidder's name", async () => {
    getBids.mockResolvedValue([]);
    const maximum = (id: string, maxAmount: string, placedAt: string) => ({
      id,
      lotId: "lot_1",
      userId: "user_2",
      bidderName: "Early Bidder",
      buyerLegalEntityId: "acct",
      maxAmount,
      placedAt: new Date(placedAt),
    });
    getMaximums.mockResolvedValue({
      kind: "ok",
      rows: [
        maximum("max_low", "500.00", "2026-11-24T10:00:00Z"),
        maximum("max_high", "9000.00", "2026-11-25T10:00:00Z"),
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
  });

  it("keeps the bids and says why the maximums are missing: refused, or failed", async () => {
    for (const read of [{ kind: "forbidden" }, { kind: "error" }] as const) {
      getMaximums.mockResolvedValue(read);

      const result = await loadAdminLotBidsPage("lot_1");

      expect(result.rows).toHaveLength(1);
      expect(result.scheduledMaximums).toEqual(read);
    }
  });

  it("returns empty rows when bids fail", async () => {
    getBids.mockRejectedValue(new Error("network"));

    const result = await loadAdminLotBidsPage("lot_1");

    expect(result.rows).toEqual([]);
    expect(result.capped).toBe(false);
  });
});
