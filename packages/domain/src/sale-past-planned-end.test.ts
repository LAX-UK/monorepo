import { describe, expect, it } from "vitest";
import { salePastPlannedEndWithOpenLots } from "./sale-past-planned-end.js";

const NOW = new Date("2026-12-07T12:00:00Z");
const PAST = new Date("2026-12-07T09:00:00Z");

describe("salePastPlannedEndWithOpenLots", () => {
  it("states the open lots and the end once the end has passed", () => {
    expect(salePastPlannedEndWithOpenLots({ saleEndTime: PAST, openLots: 3, now: NOW })).toEqual({
      openLots: 3,
      saleEndTime: PAST,
    });
  });

  it("is null before the planned end", () => {
    const later = new Date("2026-12-07T18:00:00Z");
    expect(
      salePastPlannedEndWithOpenLots({ saleEndTime: later, openLots: 3, now: NOW }),
    ).toBeNull();
  });

  it("is null when no lot is open", () => {
    expect(salePastPlannedEndWithOpenLots({ saleEndTime: PAST, openLots: 0, now: NOW })).toBeNull();
  });
});
