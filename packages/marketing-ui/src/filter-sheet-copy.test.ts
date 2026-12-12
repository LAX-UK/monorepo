import { describe, expect, it } from "vitest";
import {
  FILTER_SHEET_CANCEL,
  FILTER_SHEET_CLEAR_ALL,
  FILTER_SHEET_SHOW_RESULTS,
  FILTER_SHEET_TITLE,
} from "./filter-sheet-copy.js";
import { showResultsLabel } from "./filter-sheet-results-label.js";

describe("filter sheet words", () => {
  it("uses the shared title and reset-all wording", () => {
    expect(FILTER_SHEET_TITLE).toBe("Filters");
    expect(FILTER_SHEET_CLEAR_ALL).toBe("Reset all");
    expect(FILTER_SHEET_SHOW_RESULTS).toBe("Show results");
    expect(FILTER_SHEET_CANCEL).toBe("Cancel");
  });

  it("counts results, grouped", () => {
    expect(showResultsLabel(1)).toBe("Show results (1)");
    expect(showResultsLabel(0)).toBe("Show results (0)");
    expect(showResultsLabel(1234)).toBe("Show results (1,234)");
    expect(showResultsLabel()).toBe("Show results");
  });
});
