import { describe, expect, it } from "vitest";
import {
  SALE_LENS_IDS,
  resolveSaleListView,
  saleActiveLensId,
  saleLensHref,
  saleLensItems,
} from "./sales-lenses";

describe("the Sales tabs", () => {
  it("are All, Drafts, Upcoming, Live, Ended and Cancelled, in that order", () => {
    expect(saleLensItems({}).map((item) => item.label)).toEqual([
      "All",
      "Drafts",
      "Upcoming",
      "Live",
      "Ended",
      "Cancelled",
    ]);
    expect(SALE_LENS_IDS).toHaveLength(6);
  });

  it("link to a tab by its id, and drop filters that belong to another tab", () => {
    expect(saleLensHref("all", { lens: "ended", settlement: "settled" })).toBe("/admin/sales");
    expect(saleLensHref("live", { lens: "ended", settlement: "settled" })).toBe(
      "/admin/sales?lens=live",
    );
    expect(saleLensHref("drafts", { lens: "setup", needsSetup: "1", q: "spring" })).toBe(
      "/admin/sales?lens=drafts&q=spring",
    );
  });
});

describe("resolveSaleListView", () => {
  it("reads a tab from its lens", () => {
    expect(resolveSaleListView({ lens: "cancelled" })).toEqual({ lens: "cancelled" });
    expect(resolveSaleListView({})).toEqual({ lens: "all" });
    expect(resolveSaleListView({ lens: "nonsense" })).toEqual({ lens: "all" });
  });

  it("keeps settlement to Ended and the setup filter to Drafts", () => {
    expect(resolveSaleListView({ lens: "ended", settlement: "by_hand" })).toEqual({
      lens: "ended",
      settlement: "by_hand",
    });
    expect(resolveSaleListView({ lens: "live", settlement: "settled" })).toEqual({ lens: "live" });
    expect(resolveSaleListView({ lens: "drafts", needsSetup: "1" })).toEqual({
      lens: "drafts",
      needsSetup: true,
    });
    expect(resolveSaleListView({ lens: "live", needsSetup: "1" })).toEqual({ lens: "live" });
  });

  it.each([
    [{ lens: "closed" }, { lens: "ended", settlement: "to_settle" }],
    [{ lifecycle: "closed" }, { lens: "ended", settlement: "to_settle" }],
    [
      { lens: "settled", lifecycle: "settled" },
      { lens: "ended", settlement: "settled" },
    ],
    [
      { lens: "setup", status: "draft" },
      { lens: "drafts", needsSetup: true },
    ],
    [{ lens: "upcoming", lifecycle: "upcoming" }, { lens: "upcoming" }],
    [{ lens: "live", lifecycle: "live" }, { lens: "live" }],
    [{ status: "draft" }, { lens: "drafts" }],
    [{ status: "scheduled" }, { lens: "upcoming" }],
    [{ status: "active" }, { lens: "live" }],
    [{ status: "ended" }, { lens: "ended" }],
    [{ status: "cancelled" }, { lens: "cancelled" }],
    [{ status: "all" }, { lens: "all" }],
  ])("opens the retired link %j on %j", (params, view) => {
    expect(resolveSaleListView(params)).toEqual(view);
  });

  it("names the active tab", () => {
    expect(saleActiveLensId({ lifecycle: "closed" })).toBe("ended");
  });
});
