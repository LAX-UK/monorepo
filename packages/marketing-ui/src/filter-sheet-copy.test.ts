import { describe, expect, it } from "vitest";
import { FILTER_SHEET_COPY } from "./filter-sheet-copy.js";
import { showResultsLabel } from "./filter-sheet-results-label.js";

describe("filter sheet words", () => {
  it("uses the shared title and reset-all wording", () => {
    expect(FILTER_SHEET_COPY.title).toBe("Filters");
    expect(FILTER_SHEET_COPY.clearAll).toBe("Reset all");
  });

  it("counts results, grouped", () => {
    expect(showResultsLabel(1)).toBe("Show results (1)");
    expect(showResultsLabel(0)).toBe("Show results (0)");
    expect(showResultsLabel(1234)).toBe("Show results (1,234)");
    expect(showResultsLabel()).toBe("Show results");
  });
});
