import { describe, expect, it } from "vitest";
import { resolveEditionAvailabilityPresentation } from "./art-status-presentation.js";

describe("art status presentation", () => {
  it("maps edition availability to Available or Sold out only", () => {
    expect(resolveEditionAvailabilityPresentation("available")).toEqual({
      label: "Available",
      tone: "success",
      shape: "dot",
    });
    expect(resolveEditionAvailabilityPresentation("sold_out")).toEqual({
      label: "Sold out",
      tone: "neutral",
      shape: "check",
    });
  });
});

it("gives every art status a label and a kit tone", () => {
  for (const state of ["available", "sold_out"] as const) {
    const { label, tone } = resolveEditionAvailabilityPresentation(state);
    expect(label.length).toBeGreaterThan(0);
    expect(["neutral", "info", "success", "warning", "danger"]).toContain(tone);
  }
});

it("draws availability as on offer and sold out as ended", () => {
  expect(resolveEditionAvailabilityPresentation("available").shape).toBe("dot");
  expect(resolveEditionAvailabilityPresentation("sold_out").shape).toBe("check");
});
