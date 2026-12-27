import type { AdminSaleBoardRow } from "@/lib/admin/catalog/sale-table-row";
import type { SaleLensId } from "@/lib/admin/catalog/sales-lenses";
import { ZERO_SALES_SUMMARY } from "@/lib/admin/sales/sales-summary.fixture";
import type { AdminSalesListSummary } from "@/lib/data/http/admin-sales-summary.server";
import type { AtgOwnedStaffStateFacts, SaleStaffStateFacts } from "@auction/domain";
import { describe, expect, it } from "vitest";
import {
  SALES_LOAD_ERROR_FILTERS_KEPT,
  SALE_DELIVERY_FILTERS,
  isJunkDraft,
  lotCountLabel,
  salePanelRedirect,
  salesAttention,
  salesEmptyCopy,
  salesFilterChips,
  salesLegacyViewRedirect,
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

  describe("junk drafts", () => {
    const junk: AdminSaleBoardRow = {
      ...row,
      status: "draft",
      title: "Untitled sale",
      lotCount: 0,
      coverImageUrl: "https://example.test/stale.jpg",
    };

    it("spots a draft with no title and no lots", () => {
      expect(isJunkDraft(junk)).toBe(true);
      expect(isJunkDraft({ ...junk, title: "  " })).toBe(true);
      expect(isJunkDraft({ ...junk, title: "untitled sale" })).toBe(true);
    });

    it("leaves a titled draft, a draft with lots and any other state alone", () => {
      expect(isJunkDraft({ ...junk, title: "Autumn Contemporary" })).toBe(false);
      expect(isJunkDraft({ ...junk, lotCount: 2 })).toBe(false);
      expect(isJunkDraft({ ...junk, status: "scheduled" })).toBe(false);
    });

    it("gives the row the placeholder cover, a name and a one-line fact line", () => {
      const [sale] = toSalesStaffRows([{ ...junk, title: "" }], context);
      expect(sale?.coverImageUrl).toBeNull();
      expect(sale?.title).toBe("Untitled sale");
      expect(sale?.line.notes).toEqual([]);
    });

    it("keeps the cover of a sale that is not junk", () => {
      const [sale] = toSalesStaffRows(
        [{ ...row, coverImageUrl: "https://example.test/a.jpg" }],
        context,
      );
      expect(sale?.coverImageUrl).toBe("https://example.test/a.jpg");
    });
  });

  it("marks test sales so the list can badge them", () => {
    const [test, ordinary] = toSalesStaffRows([{ ...row, isTest: true }, row], context);
    expect(test?.isTest).toBe(true);
    expect(ordinary?.isTest).toBeUndefined();
  });

  it("shows the state staff see for a sale ATG owns, never lax's draft", () => {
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
        ...ZERO_SALES_SUMMARY,
        draftNeedsSetupCount: 2,
      },
    );
    expect(setup?.count).toBe(2);
    expect(setup?.label).toBe("draft sales need setup");
    expect(setup?.href).toBe("/admin/sales?lens=drafts&needsSetup=1");
  });

  describe("the setup item says what is missing", () => {
    const setupOf = (over: Partial<AdminSalesListSummary>, canSetUp = true) =>
      salesAttention({}, { ...ZERO_SALES_SUMMARY, ...over }, null, canSetUp)[0];
    const reasons = (noLotsCount: number, noVenueCount: number, saleId: string | null = null) => ({
      noLotsCount,
      noVenueCount,
      saleId,
    });

    it("names the one reason when every draft lacks the same thing", () => {
      expect(setupOf({ draftNeedsSetupCount: 1, draftSetup: reasons(1, 0) })?.label).toBe(
        "draft sale has no lots yet",
      );
      expect(setupOf({ draftNeedsSetupCount: 3, draftSetup: reasons(3, 0) })?.label).toBe(
        "draft sales have no lots yet",
      );
      expect(setupOf({ draftNeedsSetupCount: 1, draftSetup: reasons(0, 1) })?.label).toBe(
        "draft sale has no venue",
      );
      expect(setupOf({ draftNeedsSetupCount: 2, draftSetup: reasons(0, 2) })?.label).toBe(
        "draft sales have no venue",
      );
    });

    it("keeps the general line when the reasons differ or overlap", () => {
      expect(setupOf({ draftNeedsSetupCount: 2, draftSetup: reasons(1, 1) })?.label).toBe(
        "draft sales need setup",
      );
      // One sale with neither lots nor a venue.
      expect(setupOf({ draftNeedsSetupCount: 1, draftSetup: reasons(1, 1) })?.label).toBe(
        "draft sale needs setup",
      );
    });

    it("links one sale to its own setup, and several to the list of them", () => {
      const one = setupOf({ draftNeedsSetupCount: 1, draftSetup: reasons(1, 0, "sale_9") });
      expect(one?.href).toBe("/admin/sales/sale_9/setup");
      const many = setupOf({ draftNeedsSetupCount: 2, draftSetup: reasons(2, 0) });
      expect(many?.href).toBe("/admin/sales?lens=drafts&needsSetup=1");
    });

    it("links one sale to the list for staff who may not open setup", () => {
      const one = setupOf({ draftNeedsSetupCount: 1, draftSetup: reasons(1, 0, "sale_9") }, false);
      expect(one?.href).toBe("/admin/sales?lens=drafts&needsSetup=1");
    });

    it("reads a summary without setup reasons as none", () => {
      const { draftSetup: _omitted, ...older } = ZERO_SALES_SUMMARY;
      const [item] = salesAttention({}, {
        ...older,
        draftNeedsSetupCount: 2,
      } as AdminSalesListSummary);
      expect(item?.label).toBe("draft sales need setup");
      expect(item?.href).toBe("/admin/sales?lens=drafts&needsSetup=1");
    });

    it("falls back to the list when the one sale is not known", () => {
      const one = setupOf({ draftNeedsSetupCount: 1, draftSetup: reasons(1, 0) });
      expect(one?.href).toBe("/admin/sales?lens=drafts&needsSetup=1");
    });

    it("says the count could not be loaded when there is no summary", () => {
      expect(salesAttention({}, null)).toEqual([
        {
          id: "setup-unavailable",
          count: 0,
          label: "Couldn't load the draft sales that need setup",
          href: "",
          unavailable: true,
        },
      ]);
    });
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
    const summary = { ...ZERO_SALES_SUMMARY, draftNeedsSetupCount: 1 };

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
        [1, "draft sale needs setup", "Finish setup"],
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
      ...ZERO_SALES_SUMMARY,
      draftCount: 3,
      draftNeedsSetupCount: 1,
      lensCounts: { ...ZERO_SALES_SUMMARY.lensCounts, setup: 2 },
    };
    const [banner] = salesAttention({}, summary);
    const draftCard = salesMetrics({}, summary).find((metric) => metric.id === "draft");
    expect(banner?.count).toBe(1);
    expect(draftCard?.hint).toBe("1 needs setup");
  });

  describe("the cards", () => {
    const summary = {
      ...ZERO_SALES_SUMMARY,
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

    it("shows a dash and says it could not load, never a zero, when there is no summary", () => {
      const cards = salesMetrics({}, null);
      expect(cards.map((metric) => metric.id)).toEqual(["live", "upcoming", "draft", "hammer"]);
      for (const metric of cards) {
        expect(metric.value).toBeNull();
        expect(metric.emptyText).toBe("Couldn't load");
        expect(metric.hint).toBeUndefined();
      }
    });

    it("still links the counts to their tabs when there is no summary", () => {
      const live = salesMetrics({}, null).find((metric) => metric.id === "live");
      expect(live?.href).toBe("/admin/sales?lens=live");
    });

    it("links each count to the tab that lists the same sales", () => {
      expect(card("live")?.href).toBe("/admin/sales?lens=live");
      expect(card("upcoming")?.href).toBe("/admin/sales?lens=upcoming");
      expect(card("draft")?.href).toBe("/admin/sales?lens=drafts");
      expect(card("hammer")?.href).toBeUndefined();
    });
  });

  it("keeps the search as a chip and leaves the sort to the column headers", () => {
    const chips = salesFilterChips([
      { id: "q", label: "Search: autumn", clearHref: "/admin/sales" },
      { id: "deliveryMode", label: "Delivery: Onsite", clearHref: "/admin/sales" },
    ]);
    expect(chips.map((chip) => chip.id)).toEqual(["q", "deliveryMode"]);
  });

  it("shows the order each tab opens in as a sorted column", () => {
    expect(salesSortState(undefined, "all")).toEqual({ columnId: "starts", direction: "desc" });
    expect(salesSortState(undefined, "upcoming")).toEqual({ columnId: "starts", direction: "asc" });
    expect(salesSortState(undefined, "live")).toEqual({ columnId: "ends", direction: "asc" });
    expect(salesSortState(undefined, "ended")).toEqual({ columnId: "ends", direction: "desc" });
    expect(salesSortState(undefined, "cancelled")).toEqual({
      columnId: "starts",
      direction: "desc",
    });
    expect(salesSortState(undefined, "drafts")).toEqual({ columnId: "added", direction: "desc" });
  });

  it("shows the order the URL names over the tab's own, and ignores one it does not know", () => {
    expect(salesSortState("endDesc", "all")).toEqual({ columnId: "ends", direction: "desc" });
    expect(salesSortState("createdAsc", "live")).toEqual({ columnId: "added", direction: "asc" });
    expect(salesSortState("nonsense", "live")).toEqual({ columnId: "ends", direction: "asc" });
  });

  it("sorts Starts and Ends both ways, and leaves the URL clean for the tab's own order", () => {
    const click = (columnId: string, direction: "asc" | "desc", lens: SaleLensId) =>
      salesSortHref({}, { columnId, direction }, lens);
    expect(click("starts", "asc", "all")).toBe("/admin/sales?sort=startAsc");
    expect(click("starts", "desc", "all")).toBe("/admin/sales");
    expect(click("ends", "asc", "all")).toBe("/admin/sales?sort=endAsc");
    expect(click("ends", "desc", "all")).toBe("/admin/sales?sort=endDesc");
    expect(click("ends", "asc", "live")).toBe("/admin/sales");
    expect(click("ends", "desc", "live")).toBe("/admin/sales?sort=endDesc");
    expect(click("added", "asc", "drafts")).toBe("/admin/sales?sort=createdAsc");
    expect(click("added", "desc", "drafts")).toBe("/admin/sales");
  });

  it("returns to the first page when the sort changes", () => {
    expect(salesSortHref({ offset: "50" }, { columnId: "ends", direction: "asc" }, "all")).toBe(
      "/admin/sales?sort=endAsc",
    );
  });

  it("leaves the order alone for a column the server cannot sort", () => {
    expect(salesSortHref({ sort: "endAsc" }, { columnId: "lots", direction: "asc" }, "all")).toBe(
      "/admin/sales?sort=endAsc",
    );
  });

  it("filters by every way a sale is sold, hybrid included", () => {
    expect(SALE_DELIVERY_FILTERS.map((option) => option.value)).toEqual([
      "online",
      "onsite",
      "hybrid",
    ]);
    expect(SALE_DELIVERY_FILTERS.map((option) => option.label)).toEqual([
      "Online",
      "Onsite",
      "Hybrid",
    ]);
  });

  it("words a failed load with no technical detail", () => {
    expect(SALES_LOAD_ERROR_FILTERS_KEPT).toBe("Your filters are kept.");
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

describe("salesLegacyViewRedirect", () => {
  it("moves old links to the current form", () => {
    expect(salesLegacyViewRedirect({ lens: "closed" })).toBe(
      "/admin/sales?lens=ended&settlement=to_settle",
    );
    expect(salesLegacyViewRedirect({ lifecycle: "settled" })).toBe(
      "/admin/sales?lens=ended&settlement=settled",
    );
    expect(salesLegacyViewRedirect({ lens: "setup" })).toBe(
      "/admin/sales?lens=drafts&needsSetup=1",
    );
    expect(salesLegacyViewRedirect({ status: "scheduled", q: "abc" })).toBe(
      "/admin/sales?q=abc&lens=upcoming",
    );
  });

  it("leaves current links alone", () => {
    expect(salesLegacyViewRedirect({ lens: "ended", settlement: "settled" })).toBeNull();
    expect(salesLegacyViewRedirect({ lens: "drafts", needsSetup: "1" })).toBeNull();
    expect(salesLegacyViewRedirect({})).toBeNull();
  });
});

describe("salesEmptyCopy", () => {
  it("gives each tab its own words", () => {
    expect(salesEmptyCopy("live").title).toBe("No sale is live right now.");
    expect(salesEmptyCopy("upcoming")).toMatchObject({
      title: "Nothing scheduled yet.",
      offersNewSale: true,
    });
    expect(salesEmptyCopy("drafts").title).toBe("No drafts.");
    expect(salesEmptyCopy("ended").title).toBe("No sale has ended yet.");
    expect(salesEmptyCopy("cancelled").title).toBe("No cancelled sales.");
    expect(salesEmptyCopy("all").title).toBe("No sales yet");
  });

  it("adds the next start to the Live tab only, and only when there is one", () => {
    expect(salesEmptyCopy("live", "2026-12-20T10:00:00.000Z").nextStartsAt).toBe(
      "2026-12-20T10:00:00.000Z",
    );
    expect(salesEmptyCopy("live", null).nextStartsAt).toBeUndefined();
    expect(salesEmptyCopy("upcoming", "2026-12-20T10:00:00.000Z").nextStartsAt).toBeUndefined();
  });
});
