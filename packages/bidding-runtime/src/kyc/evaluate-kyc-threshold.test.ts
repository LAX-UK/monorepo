import { describe, expect, it } from "vitest";
import { evaluateKycThresholdRequirement } from "./evaluate-kyc-threshold.js";

describe("evaluateKycThresholdRequirement", () => {
  it("requires KYC when exposure meets threshold and user is not approved", () => {
    expect(
      evaluateKycThresholdRequirement({
        userKycStatus: "unverified",
        latestSessionStatus: null,
        exposureTotal: 1500,
        thresholdAmount: 1000,
      }).requiresKyc,
    ).toBe(true);
  });

  it("does not require KYC when approved despite high exposure", () => {
    expect(
      evaluateKycThresholdRequirement({
        userKycStatus: "approved",
        latestSessionStatus: "approved",
        exposureTotal: 5000,
        thresholdAmount: 1000,
      }).requiresKyc,
    ).toBe(false);
  });

  it("treats pending session created as unverified for threshold", () => {
    const result = evaluateKycThresholdRequirement({
      userKycStatus: "pending",
      latestSessionStatus: "created",
      exposureTotal: 2000,
      thresholdAmount: 1000,
    });
    expect(result.effectiveUserStatus).toBe("unverified");
    expect(result.requiresKyc).toBe(true);
  });

  it("weighs the bid in flight on top of existing exposure", () => {
    const input = {
      userKycStatus: "unverified" as const,
      latestSessionStatus: null,
      exposureTotal: 0,
      thresholdAmount: 1000,
    };

    expect(evaluateKycThresholdRequirement({ ...input, proposedAmount: 999 }).requiresKyc).toBe(
      false,
    );
    expect(evaluateKycThresholdRequirement({ ...input, proposedAmount: 50_000 }).requiresKyc).toBe(
      true,
    );
    expect(
      evaluateKycThresholdRequirement({ ...input, exposureTotal: 600, proposedAmount: 400 })
        .requiresKyc,
    ).toBe(true);
  });
});
