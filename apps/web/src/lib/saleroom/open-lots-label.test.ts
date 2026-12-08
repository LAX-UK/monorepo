import { describe, expect, it } from "vitest";
import { formatOpenLotsLabel } from "./open-lots-label";

describe("formatOpenLotsLabel", () => {
  it("uses the singular for one lot only", () => {
    expect(formatOpenLotsLabel(1)).toBe("1 open lot");
    expect(formatOpenLotsLabel(2)).toBe("2 open lots");
    expect(formatOpenLotsLabel(1200)).toBe("1,200 open lots");
  });
});
