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
    expect(sale?.atg).toMatchObject({
      refusal: "Bidding is open on ATG. Close the ATG auction first.",
      closable: false,
      checkable: true,
      publicUrl: null,
    });
    expect(sale?.line.facts.map((segment) => segment.text)).toEqual([
      "On ATG, private test",
      "265 lots",
    ]);
    expect(sale?.when).toMatchObject({ phoneLabel: "First lot ends", endsNote: "First lot ends" });
  });

  it("disables lax bid actions only when ATG owns the sale", () => {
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
    expect(onAtgDraft?.atg).toBeUndefined();
    expect(onAtgDraft?.status.label).toBe("Draft");
    expect(owned?.atg?.refusal).toContain("Close the ATG auction first");
    expect(plain?.atg).toBeUndefined();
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
        draftNeedsSetupCount: 2,
      },
    );
    expect(setup?.count).toBe(2);
    expect(setup?.label).toBe("draft sales need setting up");
    expect(setup?.href).toBe("/admin/sales?lens=setup&status=draft");
  });

  describe("the ATG attention items", () => {
    const entry = (...saleIds: string[]) => ({ count: saleIds.length, saleIds });
    const read = (over = {}) => ({
      status: "ok" as const,
      attention: {
        ready_to_close: entry("s1"),
        not_confirmed: entry("s2"),
        changed_on_atg: entry("s3", "s4"),
        no_lots_sent: entry(),
        ...over,
      },
    });
    const summary = { ...EMPTY_ADMIN_SALES_LIST_SUMMARY, draftNeedsSetupCount: 1 };

    it("leaves them out for staff who may not act on ATG", () => {
      expect(salesAttention({}, summary, null).map((item) => item.id)).toEqual(["setup"]);
      expect(salesAttention({}, summary).map((item) => item.id)).toEqual(["setup"]);
    });

    it("names each in the design's order and words, with the action to take", () => {
      const items = salesAttention({}, summary, read()).filter((item) => item.count > 0);
      expect(items.map((item) => [item.count, item.label, item.actionLabel])).toEqual([
        [1, "sale has finished bidding on ATG", "Close on ATG"],
        [1, "ATG sale has not been checked for over an hour", "Open ATG sync"],
        [2, "ATG sales have changed on ATG", "Open ATG sync"],
        [1, "draft sale needs setting up", "Finish setup"],
      ]);
    });

    it("says every kind, including no lots sent", () => {
      const all = read({ no_lots_sent: entry("s9") });
      const labels = salesAttention({}, summary, all).map((item) => item.label);
      expect(labels).toContain("ATG sale has no lots");
    });

    it("links one sale to its ATG tab", () => {
      const byId = Object.fromEntries(
        salesAttention({}, summary, read()).map((i) => [i.id, i.href]),
      );
      expect(byId["atg-ready_to_close"]).toBe("/admin/sales/s1/atg");
      expect(byId["atg-not_confirmed"]).toBe("/admin/sales/s2/atg");
    });

    it("links several sales to the list of exactly those sales", () => {
      const href = salesAttention({}, summary, read()).find(
        (i) => i.id === "atg-changed_on_atg",
      )?.href;
      expect(href).toBe("/admin/sales?atg_attention=changed_on_atg");
    });

    it("raises nothing for a count of none", () => {
      const items = salesAttention({}, summary, read());
      expect(items.find((item) => item.id === "atg-no_lots_sent")).toBeUndefined();
    });

    it("says the items could not be loaded, rather than showing none", () => {
      const items = salesAttention({}, summary, { status: "unavailable" });
      expect(items[0]).toMatchObject({
        id: "atg-unavailable",
        label: "Couldn't load ATG items",
        unavailable: true,
      });
      expect(items.at(-1)?.id).toBe("setup");
    });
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
