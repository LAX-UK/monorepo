import { describe, expect, it } from "vitest";
import {
  STAFF_LOT_PHASE_LABEL,
  STAFF_SALE_OVERLAY_LABEL,
  STAFF_SALE_PHASE_LABEL,
  STAFF_SALE_RUNS_ON_LABEL,
  staffSaleStateLabel,
} from "./staff-state-words.js";

describe("staffSaleStateLabel", () => {
  it("reads the phase when nothing overlays it", () => {
    expect(staffSaleStateLabel({ phase: "bidding_closed" })).toBe("Bidding closed");
    expect(staffSaleStateLabel({ phase: "upcoming" })).toBe("Upcoming");
  });

  it("reads the overlay in place of the phase", () => {
    expect(staffSaleStateLabel({ phase: "live", overlay: "not_confirmed" })).toBe("Not confirmed");
    expect(staffSaleStateLabel({ phase: "live", overlay: "changed_on_atg" })).toBe(
      "Changed on ATG",
    );
  });
});

describe("staff state words", () => {
  it("names every phase, overlay, lot phase and platform in sentence case", () => {
    const words = [
      ...Object.values(STAFF_SALE_PHASE_LABEL),
      ...Object.values(STAFF_SALE_OVERLAY_LABEL),
      ...Object.values(STAFF_LOT_PHASE_LABEL),
    ];
    for (const word of words) expect(word).toMatch(/^[A-Z][a-z]+( [a-zA-Z]+)*$/);
    expect(STAFF_SALE_RUNS_ON_LABEL).toEqual({ lax: "lax bid", atg: "ATG" });
  });
});
