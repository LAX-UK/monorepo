import { describe, expect, it } from "vitest";
import { AUTOMATIC_PAYOUTS_OFF, decideAutomaticPayoutRun } from "./automatic-payout-run-policy.js";

describe("decideAutomaticPayoutRun", () => {
  it("allows a run when automatic payouts are on", () => {
    expect(decideAutomaticPayoutRun({ automaticEnabled: true })).toEqual({ allowed: true });
  });

  it("refuses a run when automatic payouts are off", () => {
    expect(decideAutomaticPayoutRun({ automaticEnabled: false })).toEqual({
      allowed: false,
      reason: AUTOMATIC_PAYOUTS_OFF,
    });
  });
});
