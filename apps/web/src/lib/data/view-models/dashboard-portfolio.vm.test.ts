import type { Lot, PortfolioRow } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  buildPortfolioAnalytics,
  filterPortfolioRows,
  filterPortfolioRowsByTitle,
} from "./dashboard-portfolio.vm";

const checkout = (
  hammerMajor: string,
  premiumMajor: string,
  totalMajor: string,
  kind: "flat" | "tiered" = "flat",
) => ({
  hammerMajor,
  premiumMajor,
  totalMajor,
  policyId: kind === "tiered" ? "tiered:s1" : "flat:lot",
  kind,
});

function makeRow(partial: {
  id?: string;
  title?: string;
  endYear?: number;
  payment?: PortfolioRow["payment"];
  checkout?: ReturnType<typeof checkout> | null;
  artistId?: string | null;
  categoryId?: string | null;
}): PortfolioRow {
  const y = partial.endYear ?? 2023;
  const lot = {
    id: partial.id ?? "lot-1",
    title: partial.title ?? "Work",
    currentPrice: "100",
    buyerPremiumRate: "0.25",
    checkoutPricing:
      partial.checkout === null ? undefined : (partial.checkout ?? checkout("100", "25", "125")),
    categoryId: partial.categoryId ?? "c1",
    categoryIds: partial.categoryId ? [partial.categoryId] : ["c1"],
    endTime: new Date(Date.UTC(y, 5, 10)),
    images: [],
    artistId: partial.artistId ?? null,
    medium: null,
    dimensions: null,
    marketingDetails: null,
  } as unknown as Lot;
  return { lot, payment: partial.payment ?? null };
}

describe("filterPortfolioRowsByTitle", () => {
  it("filters by title substring", () => {
    const rows = [makeRow({ title: "Alpha" }), makeRow({ id: "2", title: "Beta" })];
    expect(filterPortfolioRowsByTitle(rows, "alp")).toHaveLength(1);
    expect(filterPortfolioRowsByTitle(rows, "alp")[0]?.lot.title).toBe("Alpha");
  });
});

describe("filterPortfolioRows", () => {
  it("filters by payment state and year", () => {
    const rows = [
      makeRow({
        id: "a",
        title: "One",
        endYear: 2022,
        payment: { id: "p1", status: "captured", manualReviewReason: null },
      }),
      makeRow({
        id: "b",
        title: "Two",
        endYear: 2023,
        payment: { id: "p2", status: "pending", manualReviewReason: null },
      }),
    ];
    const due = filterPortfolioRows(rows, { qLower: "", payment: "due", year: null });
    expect(due).toHaveLength(1);
    expect(due[0]?.lot.id).toBe("b");

    const y2023 = filterPortfolioRows(rows, { qLower: "", payment: "all", year: 2023 });
    expect(y2023).toHaveLength(1);
    expect(y2023[0]?.lot.id).toBe("b");
  });
});

describe("buildPortfolioAnalytics", () => {
  it("sums totals from checkoutPricing", () => {
    const rows = [
      makeRow({
        id: "1",
        checkout: checkout("200", "50", "250"),
        payment: { id: "p1", status: "captured", manualReviewReason: null },
      }),
      makeRow({
        id: "2",
        checkout: checkout("100", "0", "100"),
        payment: { id: "p2", status: "pending", manualReviewReason: null },
      }),
    ];
    const a = buildPortfolioAnalytics(rows);
    expect(a.totalRows).toBe(2);
    expect(a.totalSpentFormatted).toContain("350");
    expect(a.outstandingFormatted).toContain("100");
  });
});

describe("buildPortfolioAnalytics totals", () => {
  const spent = (totals: string[]) =>
    buildPortfolioAnalytics(
      totals.map((total, index) =>
        makeRow({
          id: String(index),
          checkout: checkout(total, "0", total),
          payment: { id: `p${index}`, status: "captured", manualReviewReason: null },
        }),
      ),
    ).totalSpentFormatted;

  it.each([
    [["1250"], "£1,250.00"],
    [["19.99", "0.01"], "£20.00"],
    [["8.35", "1.1"], "£9.45"],
    [["0.07"], "£0.07"],
    [["1234567.89"], "£1,234,567.89"],
  ])("adds %j up as %s", (totals, expected) => {
    expect(spent(totals)).toBe(expected);
  });

  it("counts a malformed total as nothing instead of failing the render", () => {
    expect(spent(["abc", "12.50", "NaN"])).toBe("£12.50");
  });

  it("shows nothing won as £0.00", () => {
    expect(buildPortfolioAnalytics([]).totalSpentFormatted).toBe("£0.00");
  });
});
