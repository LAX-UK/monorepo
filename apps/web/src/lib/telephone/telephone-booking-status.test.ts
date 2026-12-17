import { STATUS_BADGE_DEFAULT_SHAPE } from "@auction/ui/lax/status-badge";
import { describe, expect, it } from "vitest";
import { presentLinkedBid, presentTelephoneBookingStatus } from "./telephone-booking-status";

describe("presentTelephoneBookingStatus", () => {
  it.each([
    ["requested", "Requested", "neutral", "ring"],
    ["confirmed", "Confirmed", "info", "dot"],
    ["in_progress", "In progress", "live", "dot"],
    ["completed", "Completed", "success", "check"],
    ["cancelled", "Cancelled", "danger", "alert"],
  ] as const)("%s → %s, %s tone (%s cue)", (status, label, tone, shape) => {
    expect(presentTelephoneBookingStatus(status)).toEqual({ label, tone });
    expect(STATUS_BADGE_DEFAULT_SHAPE[tone]).toBe(shape);
  });

  it("renders an unknown status humanised and neutral", () => {
    expect(presentTelephoneBookingStatus("on_hold")).toEqual({ label: "On hold", tone: "neutral" });
  });
});

describe("presentLinkedBid", () => {
  it("winning is success and outbid is warning", () => {
    expect(presentLinkedBid("winning")).toEqual({ label: "Winning", tone: "success" });
    expect(presentLinkedBid("outbid")).toEqual({ label: "Outbid", tone: "warning" });
  });
});
