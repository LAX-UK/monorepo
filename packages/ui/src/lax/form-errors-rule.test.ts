import { describe, expect, it } from "vitest";
import { SUMMARY_MIN_FIELDS, formShowsSummary } from "./form-errors-rule.js";

describe("formShowsSummary", () => {
  it("needs a summary only from two fields that can error", () => {
    expect(SUMMARY_MIN_FIELDS).toBe(2);
    expect(formShowsSummary(0)).toBe(false);
    expect(formShowsSummary(1)).toBe(false);
    expect(formShowsSummary(2)).toBe(true);
    expect(formShowsSummary(9)).toBe(true);
  });
});
