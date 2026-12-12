import { describe, expect, it } from "vitest";
import { FILTER_SHEET_COPY, showResultsLabel } from "./filter-sheet-copy.js";

describe("filter sheet words", () => {
  it("uses the shared title and clear-all wording", () => {
    expect(FILTER_SHEET_COPY.title).toBe("Filters");
    expect(FILTER_SHEET_COPY.clearAll).toBe("Clear all");
  });

  it("counts results, singular and grouped", () => {
    expect(showResultsLabel(1)).toBe("Show 1 result");
    expect(showResultsLabel(0)).toBe("Show 0 results");
    expect(showResultsLabel(1234)).toBe("Show 1,234 results");
    expect(showResultsLabel()).toBe("Show results");
  });
});
