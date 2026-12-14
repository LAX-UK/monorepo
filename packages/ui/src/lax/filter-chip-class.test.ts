import { describe, expect, it } from "vitest";
import { filterChipClass } from "./filter-chip-class.js";

describe("filterChipClass", () => {
  it("keeps the pill and row layouts as they were", () => {
    const pill = filterChipClass({});
    expect(pill).toContain("rounded-lax-pill");
    expect(pill).toContain("h-lax-control-md");
    expect(pill).toContain("px-3.5");
    const row = filterChipClass({ layout: "row" });
    expect(row).toContain("min-h-lax-control-lg");
    expect(row).toContain("w-full");
    expect(row).not.toContain("min-w-lax-control-md");
  });

  it("draws a cell as a compact control-md square on the control radius", () => {
    const cell = filterChipClass({ layout: "cell" });
    expect(cell).toContain("h-lax-control-md");
    expect(cell).toContain("min-w-lax-control-md");
    expect(cell).toContain("rounded-lax-control");
    expect(cell).toContain("justify-center");
    expect(cell).toContain("lax-target");
    expect(cell).toContain("lax-focus");
    expect(cell).not.toContain("rounded-lax-pill");
  });

  it("shares the selected, unavailable and hover states across layouts", () => {
    for (const layout of ["pill", "row", "cell"] as const) {
      const selected = filterChipClass({ layout, selected: true });
      expect(selected).toContain("border-lax-ink");
      expect(selected).toContain("lax-overlay-selected");
      expect(selected).toContain("font-semibold");
      const unavailable = filterChipClass({ layout, unavailable: true });
      expect(unavailable).toContain("border-dashed");
      expect(unavailable).toContain("text-lax-subtle");
      expect(unavailable).toContain("cursor-not-allowed");
      expect(filterChipClass({ layout })).toContain("hover:lax-overlay-hover");
    }
  });
});
