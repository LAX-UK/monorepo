import { describe, expect, it } from "vitest";
import { presentTelephoneBookingStatus } from "./telephone-booking-status";

describe("presentTelephoneBookingStatus", () => {
  it.each([
    ["requested", "Requested"],
    ["confirmed", "Confirmed"],
    ["in_progress", "In progress"],
    ["completed", "Completed"],
    ["cancelled", "Cancelled"],
  ])("%s → %s, neutral (the secondary badge's tone)", (status, label) => {
    expect(presentTelephoneBookingStatus(status)).toEqual({ label, tone: "neutral" });
  });

  it("renders an unknown status humanised and neutral", () => {
    expect(presentTelephoneBookingStatus("on_hold")).toEqual({ label: "On hold", tone: "neutral" });
  });
});
