import { describe, expect, it } from "vitest";
import {
  PORTAL_PAYOUT_STATUSES,
  resolvePortalPayoutStatusPresentation,
} from "./portal-payout-status.presenter.js";

describe("portal payout status presenter", () => {
  it("maps known statuses", () => {
    expect(resolvePortalPayoutStatusPresentation("pending_refund_period").label).toBe(
      "In cancellation period",
    );
    expect(resolvePortalPayoutStatusPresentation("due").label).toBe("Due");
    expect(resolvePortalPayoutStatusPresentation("paid").label).toBe("Paid");
    expect(resolvePortalPayoutStatusPresentation("cancelled").label).toBe("Cancelled");
  });

  it("gives every status a label and a kit tone", () => {
    for (const status of Object.keys(PORTAL_PAYOUT_STATUSES)) {
      const { label, tone } = resolvePortalPayoutStatusPresentation(status);
      expect(label.length).toBeGreaterThan(0);
      expect(["neutral", "info", "success", "warning", "danger"]).toContain(tone);
    }
  });

  it("shows an unknown status by its humanised name in the warning tone", () => {
    expect(resolvePortalPayoutStatusPresentation("on_hold")).toEqual({
      label: "On hold",
      tone: "warning",
    });
  });

  it("marks a cancelled payout as over, not as not started", () => {
    expect(resolvePortalPayoutStatusPresentation("cancelled")).toMatchObject({ shape: "check" });
  });
});
