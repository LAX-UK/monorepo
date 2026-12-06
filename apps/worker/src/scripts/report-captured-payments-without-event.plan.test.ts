import { describe, expect, it } from "vitest";
import { reportCapturedWithoutEvent } from "./report-captured-payments-without-event.plan.js";

describe("reporting captured payments with no capture event", () => {
  it("counts them, and how many have a recorded clearance time to date them from", () => {
    expect(
      reportCapturedWithoutEvent([
        { paymentId: "p-1", hasClearedAt: true },
        { paymentId: "p-2", hasClearedAt: false },
        { paymentId: "p-3", hasClearedAt: false },
      ]),
    ).toEqual({
      total: 3,
      withClearedAt: 1,
      withoutAnyDate: 2,
      paymentIds: ["p-1", "p-2", "p-3"],
    });
  });

  it("reports nothing when every captured payment is dated", () => {
    expect(reportCapturedWithoutEvent([])).toEqual({
      total: 0,
      withClearedAt: 0,
      withoutAnyDate: 0,
      paymentIds: [],
    });
  });
});
