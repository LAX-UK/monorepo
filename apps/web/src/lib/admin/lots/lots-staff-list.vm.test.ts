import type { AdminLotTableRow } from "@/lib/admin/catalog/lot-table-row";
import { lotLensHref } from "@/lib/admin/catalog/lots-lenses";
import { EMPTY_ADMIN_LOTS_LIST_SUMMARY } from "@/lib/data/http/admin-lots-summary.server";
import type { LotStaffRead } from "@auction/domain";
import { ATG_RUNS_ON_HINT, type AtgLotOutcome } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  LOTS_DEFAULT_SORT,
  lotPanelRedirect,
  lotsAttention,
  lotsFilterChips,
  lotsMetrics,
  lotsMetricsPeriod,
  lotsRangeSummary,
  lotsSortHref,
  lotsSortState,
  toLotsStaffRows,
} from "./lots-staff-list.vm";

const row: AdminLotTableRow = {
  id: "lot_1",
  title: "Blue Interior",
  lotNumber: 12,
  thumbnailUrl: null,
  estimateDisplay: { primary: "—" },
  imageCount: 0,
  artistLabel: "Ada Lovelace",
  saleId: "sale_1",
  saleTitle: "Autumn Contemporary",
  saleStatus: "draft",
  saleDeliveryMode: "online",
  auctionType: "english",
  status: "ended",
  endTimeIso: "2026-10-20T18:00:00.000Z",
  endTimeLabel: "",
  hammerDisplay: { primary: "£4,200.00" },
  canDelete: false,
  hasWinner: true,
  createdAtIso: "2026-09-01T09:00:00.000Z",
  featuredRank: null,
  saleFeaturedCount: 0,
};

describe("lots staff list view model", () => {
  it("reads an ended lot with a winner as sold, and leaves empty money empty", () => {
    const [lot] = toLotsStaffRows([row], { lot_1: "2026-10-21T10:00:00.000Z" });
    expect(lot?.status).toEqual({ label: "Sold", tone: "success" });
    expect(lot?.estimate).toBeNull();
    expect(lot?.hammer).toBe("£4,200.00");
    expect(lot?.context).toBe("Lot 12 · Ada Lovelace");
    expect(lot?.inDraftSale).toBe(true);
    expect(lot?.withdrawalRequestedAt).toBe("2026-10-21T10:00:00.000Z");
  });

  it("carries where the lot is featured and how full its sale's list is", () => {
    const [lot] = toLotsStaffRows([{ ...row, featuredRank: 3, saleFeaturedCount: 7 }]);
    expect(lot).toMatchObject({
      saleId: "sale_1",
      saleStatus: "draft",
      featuredRank: 3,
      saleFeaturedCount: 7,
    });
  });

  describe("a lot that sells on ATG", () => {
    const NOW = new Date("2026-12-13T18:00:00Z");
    const hour = (offset: number) => new Date(NOW.getTime() + offset * 3_600_000).toISOString();
    const atgLot = (
      outcome: AtgLotOutcome,
      sale: Partial<LotStaffRead["sale"]> = {},
      extra: Partial<Pick<LotStaffRead, "hammerPrice" | "numberOfBids">> = {},
    ): AdminLotTableRow => ({
      ...row,
      status: "draft",
      hasWinner: false,
      staff: {
        outcome,
        hammerPrice: null,
        numberOfBids: 0,
        ...extra,
        sale: {
          status: "draft",
          startTime: hour(-24),
          endTime: hour(24),
          sellingPlatform: "atg",
          atgRemoteStatus: "published",
          atgLinked: true,
          atgLotCount: 4,
          atgEndedLotCount: 0,
          atgSoldLotCount: 0,
          atgSyncEnabled: true,
          atgLastPolledAt: hour(0),
          ...sale,
        } as LotStaffRead["sale"],
      },
    });
    const read = (lot: AdminLotTableRow) => toLotsStaffRows([lot], {}, NOW)[0];

    it.each([
      ["upcoming", atgLot("open", { startTime: hour(24) }), "Upcoming"],
      ["live", atgLot("open"), "Live"],
      ["ended on ATG while the auction is open", atgLot("sold"), "Closed"],
      [
        "sold in a closed auction",
        atgLot("sold", { atgRemoteStatus: "closed", atgClosedAt: hour(-1) }),
        "Sold",
      ],
      [
        "not sold in a closed auction",
        atgLot("not_sold", { atgRemoteStatus: "closed", atgClosedAt: hour(-1) }),
        "Not sold",
      ],
    ])("reads a %s lot as %s, never as Draft", (_name, lot, label) => {
      expect(read(lot)?.status.label).toBe(label);
    });

    const closedSale = { atgRemoteStatus: "closed", atgClosedAt: hour(-1) } as const;

    it("shows ATG's hammer only for a sold lot, in the list's money format", () => {
      const sold = atgLot("sold", closedSale, { hammerPrice: "9200.00", numberOfBids: 5 });
      expect(read(sold)?.hammer).toBe("£9,200.00");
      // Sold on ATG while the auction is still open: the result is not final, so no hammer shows.
      const open = atgLot("sold", {}, { hammerPrice: "9200.00", numberOfBids: 5 });
      expect(read(open)?.hammer).toBeNull();
      const unsold = atgLot("not_sold", closedSale, { hammerPrice: null });
      expect(read(unsold)?.hammer).toBeNull();
    });

    it("offers Delete for a lot on ATG only where the server would allow it", () => {
      const allowed = { ...atgLot("open", {}, { numberOfBids: 0 }), canDelete: true };
      const withBids = { ...atgLot("open", {}, { numberOfBids: 2 }), canDelete: true };
      const sold = { ...atgLot("sold", closedSale, { hammerPrice: "9200.00" }), canDelete: true };
      const refused = { ...atgLot("open"), canDelete: false };
      expect(read(allowed)?.canDelete).toBe(true);
      expect(read(withBids)?.canDelete).toBe(false);
      expect(read(sold)?.canDelete).toBe(false);
      expect(read(refused)?.canDelete).toBe(false);
    });

    it("says where it sells on the line under the title, with its explanation", () => {
      const lot = read(atgLot("open"));
      expect(lot?.onAtg).toBe(true);
      expect(lot?.line.map((segment) => segment.text)).toEqual([
        "Lot 12",
        "Ada Lovelace",
        "On ATG",
      ]);
      expect(lot?.line.at(-1)?.hint).toBe(ATG_RUNS_ON_HINT);
    });

    it("reads a lot with no ATG facts as LAX stores it", () => {
      const { staff: _staff, ...plain } = atgLot("open");
      const lot = read({ ...plain, status: "draft" });
      expect(lot?.status.label).toBe("Draft");
      expect(lot?.onAtg).toBeUndefined();
      expect(lot?.line.map((segment) => segment.text)).toEqual(["Lot 12", "Ada Lovelace"]);
    });

    it("gives a lot of a sale ATG does not own no ATG state", () => {
      const lot = read(atgLot("open", { sellingPlatform: "lax", atgRemoteStatus: "approved" }));
      expect(lot?.status.label).toBe("Draft");
      expect(lot?.onAtg).toBeUndefined();
    });
  });

  it("links the waiting work to the views that hold it, in plain words", () => {
    const [withdrawals, photos] = lotsAttention(
      {},
      { withdrawalsPending: 1, draftsMissingPhotos: 3 },
    );
    expect(withdrawals?.label).toBe("seller has asked to withdraw a lot");
    expect(withdrawals?.href).toBe("/admin/lots?lens=withdrawals");
    expect(photos?.label).toBe("draft lots have no photos");
  });

  it("formats the hammer total in full", () => {
    const metrics = lotsMetrics({ ...EMPTY_ADMIN_LOTS_LIST_SUMMARY, totalHammerValue: "1604812" });
    expect(metrics.find((metric) => metric.id === "hammer")?.value).toBe("£1,604,812.00");
  });

  it("links each count to its view, marks waiting work and trends every number when loaded", () => {
    const summary = { ...EMPTY_ADMIN_LOTS_LIST_SUMMARY, liveCount: 4, endingSoonCount: 2 };
    const bundle = (dailyCounts: number[], priorTotal: number) => ({
      currentTotal: dailyCounts.reduce((a, b) => a + b, 0),
      priorTotal,
      dailyCounts,
    });
    const trends = {
      live: bundle([3, 4, 4], 10),
      ended: bundle([1, 0, 2], 3),
      added: bundle([2, 2, 1], 10),
      hammer: bundle([0, 30, 100], 100),
    };
    const metrics = lotsMetrics(summary, trends);
    const byId = Object.fromEntries(metrics.map((metric) => [metric.id, metric]));
    // The same links as the view tabs.
    expect(byId.live).toMatchObject({ tone: "positive", href: lotLensHref("live", {}) });
    expect(byId.ending).toMatchObject({ tone: "attention", href: lotLensHref("ending", {}) });
    expect(byId.draft?.href).toBe(lotLensHref("draft", {}));
    expect(byId.live?.trend).toEqual([3, 4, 4]);
    expect(byId.live?.trendLabel).toBe("Lots open for bidding each day, last 3 days");
    expect(byId.ending?.trend).toEqual([1, 0, 2]);
    expect(byId.ending?.comparison).toMatchObject({ direction: "flat", tone: "neutral" });
    expect(byId.draft?.comparison).toMatchObject({ direction: "down", tone: "negative" });
    expect(byId.hammer?.trend).toEqual([0, 30, 100]);
    expect(byId.hammer?.comparison).toEqual({
      text: "30%",
      direction: "up",
      tone: "positive",
      basis: "hammer of lots ended each day, vs previous 3 days",
    });
    expect(lotsMetricsPeriod(trends)).toBe("All lots · daily trends over the last 3 days");

    // Without trends there is no chart, no change and no window in the period line.
    const plain = lotsMetrics(summary, { hammer: null });
    expect(plain.every((metric) => metric.trend === undefined)).toBe(true);
    expect(lotsMetricsPeriod({})).toBe("All lots");
  });

  it("keeps the search as a chip but never repeats the sort", () => {
    const chips = lotsFilterChips([
      { id: "q", label: "Search: blue", clearHref: "/admin/lots" },
      { id: "sort", label: "Sort: Ending soon", clearHref: "/admin/lots" },
      { id: "saleId", label: "Sale: Autumn Contemporary", clearHref: "/admin/lots" },
    ]);
    expect(chips.map((chip) => chip.id)).toEqual(["q", "saleId"]);
  });

  it("always shows a sorted column, newest first by default", () => {
    expect(lotsSortState(undefined)).toEqual(LOTS_DEFAULT_SORT);
    expect(lotsSortState("endingAsc")).toEqual({ columnId: "ends", direction: "asc" });
    expect(lotsSortHref({ sort: "hammerDesc" }, LOTS_DEFAULT_SORT)).toBe("/admin/lots");
  });

  it("sends an old panel link to the lot's page, still in its list", () => {
    expect(lotPanelRedirect({ offset: "50", status: "active", lot: "lot_1" })).toBe(
      "/admin/lots/lot_1?list=offset%3D50%26status%3Dactive",
    );
    expect(lotPanelRedirect({ lot: "lot_1", success: "Saved" })).toBe("/admin/lots/lot_1");
    expect(lotPanelRedirect({ status: "active" })).toBeNull();
  });

  it("counts the range with plural forms", () => {
    expect(lotsRangeSummary(0, 1, 1)).toBe("1–1 of 1 lot");
    expect(lotsRangeSummary(50, 50, 1204)).toBe("51–100 of 1,204 lots");
    expect(lotsRangeSummary(0, 50, undefined)).toBe("1–50 lots");
  });
});
