import { describe, expect, it } from "vitest";
import { buildSalesListPageModel } from "./build-sales-list-page-model";

describe("buildSalesListPageModel", () => {
  it("opens a retired Needs setup link on Drafts with the setup filter", () => {
    const model = buildSalesListPageModel({ lens: "setup" });
    expect(model.activeLensId).toBe("drafts");
    expect(model.setupFilter).toBe(true);
    expect(model.query.needsSetup).toBe(true);
    expect(model.hasListFilters).toBe(true);
  });

  it("does not count a tab as a filter, so an empty tab says what it holds", () => {
    expect(buildSalesListPageModel({ lens: "live" }).hasListFilters).toBe(false);
    expect(buildSalesListPageModel({ lens: "live", q: "spring" }).hasListFilters).toBe(true);
  });

  it("opens the retired Closed and Settled tabs on Ended with their settlement", () => {
    const closed = buildSalesListPageModel({ lens: "closed", lifecycle: "closed" });
    expect(closed.activeLensId).toBe("ended");
    expect(closed.settlementFilter).toBe("to_settle");
    expect(closed.exportFilters).toMatchObject({
      staffState: "ended",
      settlementStatus: "to_settle",
    });
    expect(buildSalesListPageModel({ lifecycle: "settled" }).settlementFilter).toBe("settled");
  });

  it("counts search and sort in active filter badge", () => {
    const model = buildSalesListPageModel({ q: "spring", sort: "startAsc" });
    expect(model.activeFilterCount).toBe(2);
  });

  describe("the order each tab opens in", () => {
    const sortOf = (sp: Record<string, string>) => buildSalesListPageModel(sp).query.sort;

    it("sorts by a visible column on every tab", () => {
      expect(sortOf({})).toBe("startDesc");
      expect(sortOf({ lens: "upcoming" })).toBe("startAsc");
      expect(sortOf({ lens: "live" })).toBe("endAsc");
      expect(sortOf({ lens: "ended" })).toBe("endDesc");
      expect(sortOf({ lens: "cancelled" })).toBe("startDesc");
      expect(sortOf({ lens: "drafts" })).toBe("createdDesc");
    });

    it("follows the sort in the URL over the tab's own", () => {
      expect(sortOf({ lens: "live", sort: "startDesc" })).toBe("startDesc");
      expect(sortOf({ sort: "endAsc" })).toBe("endAsc");
    });

    it("ignores a sort it does not know", () => {
      expect(sortOf({ lens: "live", sort: "random" })).toBe("endAsc");
    });

    it("leaves a tab's own order out of the active filters", () => {
      expect(buildSalesListPageModel({ lens: "live" }).sort).toBeUndefined();
      expect(buildSalesListPageModel({ lens: "live" }).activeFilterCount).toBe(0);
    });

    it("exports in the order on screen", () => {
      expect(buildSalesListPageModel({ lens: "live" }).exportFilters.sort).toBe("endAsc");
      expect(buildSalesListPageModel({ sort: "startAsc" }).exportFilters.sort).toBe("startAsc");
    });
  });
});
