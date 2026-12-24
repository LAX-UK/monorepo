import { describe, expect, it } from "vitest";
import { buildSalesListPageModel } from "./build-sales-list-page-model";

describe("buildSalesListPageModel", () => {
  it("resolves setup lens with draft status and needsSetup query", () => {
    const model = buildSalesListPageModel({ lens: "setup" });
    expect(model.activeLensId).toBe("setup");
    expect(model.setupLens).toBe(true);
    expect(model.query.status).toBe("draft");
    expect(model.query.needsSetup).toBe(true);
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
      expect(sortOf({ lens: "closed" })).toBe("endDesc");
      expect(sortOf({ lens: "settled" })).toBe("endDesc");
      expect(sortOf({ lens: "setup" })).toBe("createdDesc");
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

  it("provides setup lens empty copy", () => {
    const model = buildSalesListPageModel({ lens: "setup" });
    expect(model.salesEmptyDescription).toContain("fully set up");
  });
});
