import type { AdminSaleBoardRow } from "@/lib/admin/catalog/sale-table-row";
import { EMPTY_ADMIN_SALES_LIST_SUMMARY } from "@/lib/data/http/admin-sales-summary.server";
import type { AtgOwnedStaffStateFacts, SaleStaffStateFacts } from "@auction/domain";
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

const NOW = new Date("2026-12-12T10:00:00.000Z");
const context = { now: NOW };

const atgOwned = (patch: Partial<AtgOwnedStaffStateFacts> = {}): SaleStaffStateFacts => ({
  status: "draft",
  startTime: "2026-11-29T18:00:00.000Z",
  endTime: "2026-12-13T19:00:00.000Z",
  atgSyncEnabled: true,
  sellingPlatform: "atg",
  atgRemoteStatus: "published",
  atgLotCount: 265,
  atgEndedLotCount: 0,
  atgPublishedAt: "2026-11-20T10:00:00.000Z",
  atgLastPolledAt: "2026-12-12T09:58:00.000Z",
  ...patch,
});

describe("sales staff list view model", () => {
  it("names how the sale is sold and counts its lots in words", () => {
    const [sale] = toSalesStaffRows([row], context);
    expect(sale?.status).toEqual({ label: "Upcoming", tone: "info", shape: "dot" });
    expect(sale?.line.facts.map((segment) => segment.text)).toEqual(["Hybrid", "1 lot"]);
    expect(sale?.saleroom).toBe(true);
    expect(sale?.editHref).toBe("/admin/sales/sale_1/edit");
    expect(lotCountLabel(0)).toBe("No lots yet");
    expect(lotCountLabel(1204)).toBe("1,204 lots");
  });

  it("leads the line with the sale's department when it is known", () => {
    const [sale] = toSalesStaffRows([{ ...row, categoryId: "cat_watches" }], {
      ...context,
      departmentOf: (id) => (id === "cat_watches" ? "Watches" : undefined),
    });
    expect(sale?.line.facts[0]?.text).toBe("Watches");
  });

  it("marks test sales so the list can badge them", () => {
    const [test, ordinary] = toSalesStaffRows([{ ...row, isTest: true }, row], context);
    expect(test?.isTest).toBe(true);
    expect(ordinary?.isTest).toBeUndefined();
  });

  it("shows the state staff see for a sale ATG owns, never LAX's draft", () => {
    const [sale] = toSalesStaffRows(
      [
        {
          ...row,
          status: "draft",
          endTimeIso: "2026-12-13T19:00:00.000Z",
          staff: { state: atgOwned(), atgAuctionType: "Timed" },
          atgDistribution: "private_test",
        },
      ],
      context,
    );
    expect(sale?.status.label).toBe("Live");
    expect(sale?.sellingOnAtg).toBe(true);
    expect(sale?.line.facts.map((segment) => segment.text)).toEqual([
      "On ATG, private test",
      "265 lots",
    ]);
    expect(sale?.when).toMatchObject({ phoneLabel: "First lot ends", endsNote: "First lot ends" });
  });

  it("disables lax.bid actions only when ATG owns the sale", () => {
    const linked: SaleStaffStateFacts = {
      status: "draft",
      startTime: row.startTimeIso,
      endTime: row.startTimeIso,
      atgSyncEnabled: true,
      sellingPlatform: "free",
      atgRemoteStatus: "created",
      atgLinked: true,
      atgApprovedAt: null,
    };
    const [onAtgDraft, owned, plain] = toSalesStaffRows(
      [
        { ...row, status: "draft", staff: { state: linked, atgAuctionType: "Timed" } },
        { ...row, status: "draft", staff: { state: atgOwned(), atgAuctionType: "Timed" } },
        { ...row, status: "draft" },
      ],
      context,
    );
    expect(onAtgDraft?.sellingOnAtg).toBeUndefined();
    expect(onAtgDraft?.status.label).toBe("Draft");
    expect(owned?.sellingOnAtg).toBe(true);
    expect(plain?.sellingOnAtg).toBeUndefined();
  });

  it("falls back to the stored status when the API sent no facts", () => {
    const [sale] = toSalesStaffRows([{ ...row, status: "ended" }], context);
    expect(sale?.status).toEqual({ label: "Ended", tone: "neutral", shape: "check" });
  });

  it("points the setup work at the setup view", () => {
    const [setup] = salesAttention(
      {},
      {
        ...EMPTY_ADMIN_SALES_LIST_SUMMARY,
        lensCounts: { ...EMPTY_ADMIN_SALES_LIST_SUMMARY.lensCounts, setup: 2 },
      },
    );
    expect(setup?.count).toBe(2);
    expect(setup?.label).toBe("draft sales need setting up");
    expect(setup?.href).toBe("/admin/sales?lens=setup&status=draft");
  });

  it("formats the hammer total in full", () => {
    const metrics = salesMetrics({ ...EMPTY_ADMIN_SALES_LIST_SUMMARY, totalHammerValue: "62500" });
    expect(metrics.find((metric) => metric.id === "hammer")?.value).toBe("£62,500.00");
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
