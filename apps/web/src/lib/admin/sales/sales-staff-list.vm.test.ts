import type { AdminSaleBoardRow } from "@/lib/admin/catalog/sale-table-row";
import { EMPTY_ADMIN_SALES_LIST_SUMMARY } from "@/lib/data/http/admin-sales-summary.server";
import { type AtgSaleSellingSummary, toAtgSaleSellingSummary } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  SALES_DEFAULT_SORT,
  lotCountLabel,
  salePanelRedirect,
  salesAttention,
  salesFilterChips,
  salesMetrics,
  salesRangeSummary,
  salesSortHref,
  salesSortState,
  toSalesStaffRows,
} from "./sales-staff-list.vm";

const row: AdminSaleBoardRow = {
  saleId: "sale_1",
  title: "Autumn Contemporary",
  status: "scheduled",
  lotCount: 1,
  coverImageUrl: null,
  deliveryMode: "hybrid",
  typeLabel: "Hybrid",
  startTimeIso: "2026-11-12T18:00:00.000Z",
  startTimeLabel: "",
  endTimeIso: "2026-11-12T21:00:00.000Z",
  endTimeLabel: "",
  sparklineValues: [],
  canDelete: false,
  createdAtIso: "2026-10-01T09:00:00.000Z",
};

describe("sales staff list view model", () => {
  it("names how the sale is sold and counts its lots in words", () => {
    const [sale] = toSalesStaffRows([row]);
    expect(sale?.status).toEqual({ label: "Scheduled", tone: "info" });
    expect(sale?.context).toBe("Hybrid · 1 lot");
    expect(sale?.saleroom).toBe(true);
    expect(sale?.editHref).toBe("/admin/sales/sale_1/edit");
    expect(lotCountLabel(0)).toBe("No lots yet");
    expect(lotCountLabel(1204)).toBe("1,204 lots");
  });

  it("marks test sales so the list can badge them", () => {
    const [test, ordinary] = toSalesStaffRows([{ ...row, isTest: true }, row]);
    expect(test?.isTest).toBe(true);
    expect(ordinary?.isTest).toBeUndefined();
  });

  it("marks draft sales linked to ATG and disables lax.bid actions only when ATG owns them", () => {
    const summary = (remoteStatus: "created" | "published"): AtgSaleSellingSummary =>
      toAtgSaleSellingSummary({
        saleStatus: "draft",
        atgRemoteStatus: remoteStatus,
        atgLinked: true,
        atgSoldLotCount: 0,
        atgApprovedAt: null,
      });
    const drafts = ["s_draft", "s_live", "s_free"].map((saleId) => ({
      ...row,
      saleId,
      status: "draft" as const,
    }));
    const [onAtgDraft, live, free] = toSalesStaffRows(
      drafts,
      new Map([
        ["s_draft", summary("created")],
        ["s_live", summary("published")],
      ]),
    );
    expect(onAtgDraft).toMatchObject({ onAtg: true });
    expect(onAtgDraft?.sellingOnAtg).toBeUndefined();
    expect(live).toMatchObject({ onAtg: true, sellingOnAtg: true });
    expect(free?.onAtg).toBeUndefined();
    expect(toSalesStaffRows([row])[0]?.onAtg).toBeUndefined();
  });

  it("points the setup work at the setup view", () => {
    const [setup] = salesAttention(
      {},
      {
        ...EMPTY_ADMIN_SALES_LIST_SUMMARY,
        draftNeedsSetupCount: 2,
      },
    );
    expect(setup?.count).toBe(2);
    expect(setup?.label).toBe("draft sales need setting up");
    expect(setup?.href).toBe("/admin/sales?lens=setup&status=draft");
  });

  it("states the same needs-setup number as the Drafts card, test sales left out", () => {
    // The tab counts one test draft the cards leave out.
    const summary = {
      ...EMPTY_ADMIN_SALES_LIST_SUMMARY,
      draftCount: 3,
      draftNeedsSetupCount: 1,
      lensCounts: { ...EMPTY_ADMIN_SALES_LIST_SUMMARY.lensCounts, setup: 2 },
    };
    const [banner] = salesAttention({}, summary);
    const draftCard = salesMetrics({}, summary).find((metric) => metric.id === "draft");
    expect(banner?.count).toBe(1);
    expect(draftCard?.hint).toBe("1 needs setup");
  });

  describe("the cards", () => {
    const summary = {
      ...EMPTY_ADMIN_SALES_LIST_SUMMARY,
      activeCount: 5,
      atgActiveCount: 4,
      upcomingCount: 1,
      draftCount: 3,
      draftNeedsSetupCount: 1,
      totalHammerValue: "79574",
      atgHammerValue: "18400",
    };
    const card = (id: string, over = {}) =>
      salesMetrics({}, { ...summary, ...over }).find((metric) => metric.id === id);

    it("names the hammer period and formats it in full", () => {
      expect(card("hammer")?.label).toBe("Hammer, last 12 months");
      expect(card("hammer")?.value).toBe("£79,574.00");
    });

    it("says how much of the hammer was on ATG, and nothing when none was", () => {
      expect(card("hammer")?.hint).toBe("incl. £18,400.00 on ATG");
      expect(card("hammer", { atgHammerValue: "0" })?.hint).toBeUndefined();
    });

    it("hints how many live and upcoming sales run on ATG, and nothing at zero", () => {
      expect(card("live")?.hint).toBe("4 on ATG");
      expect(card("upcoming")?.hint).toBeUndefined();
      expect(card("upcoming", { atgUpcomingCount: 2 })?.hint).toBe("2 on ATG");
    });

    it("hints the drafts that need setup, singular and plural", () => {
      expect(card("draft")?.hint).toBe("1 needs setup");
      expect(card("draft", { draftNeedsSetupCount: 2 })?.hint).toBe("2 need setup");
      expect(card("draft", { draftNeedsSetupCount: 0 })?.hint).toBeUndefined();
    });

    it("links each count to the tab that lists the same sales", () => {
      expect(card("live")?.href).toBe("/admin/sales?lens=live&lifecycle=live");
      expect(card("upcoming")?.href).toBe("/admin/sales?lens=upcoming&lifecycle=upcoming");
      expect(card("draft")?.href).toBe("/admin/sales?status=draft");
      expect(card("hammer")?.href).toBeUndefined();
    });
  });

  it("keeps the search as a chip and leaves the sort and lifecycle to their own controls", () => {
    const chips = salesFilterChips([
      { id: "q", label: "Search: autumn", clearHref: "/admin/sales" },
      { id: "lifecycle", label: "Lifecycle: Live", clearHref: "/admin/sales" },
      { id: "deliveryMode", label: "Delivery: Onsite", clearHref: "/admin/sales" },
    ]);
    expect(chips.map((chip) => chip.id)).toEqual(["q", "deliveryMode"]);
  });

  it("always shows a sorted column", () => {
    expect(salesSortState(undefined)).toEqual(SALES_DEFAULT_SORT);
    expect(salesSortHref({}, { columnId: "starts", direction: "asc" })).toBe(
      "/admin/sales?sort=startAsc",
    );
    expect(salesRangeSummary(0, 12, 12)).toBe("1–12 of 12 sales");
  });

  it("sends an old panel link to the sale's page, still in its list", () => {
    expect(salePanelRedirect({ lens: "live", sort: "startAsc", sale: "sale_1" })).toBe(
      "/admin/sales/sale_1?list=lens%3Dlive%26sort%3DstartAsc",
    );
    expect(salePanelRedirect({ sale: "sale_1", success: "Saved" })).toBe("/admin/sales/sale_1");
    expect(salePanelRedirect({ lens: "live" })).toBeNull();
  });
});
