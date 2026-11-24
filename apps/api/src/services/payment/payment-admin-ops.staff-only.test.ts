import { describe, expect, it, vi } from "vitest";
import { markCapturedByAdmin } from "./payment-admin-ops.js";
import { refundPayment } from "./payment-refund-ops.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";

const unpaid = {
  id: "pay-1",
  lotId: "lot-1",
  amount: "100.00",
  status: "pending",
  buyerId: "buyer-1",
  sellerLegalEntityId: "le-seller",
  stripeChargeId: "ch_1",
  stripePaymentIntentId: null,
};

function depsFor(overrides: Record<string, unknown> = {}) {
  const capture = vi.fn().mockResolvedValue({ captured: true });
  const findById = vi.fn().mockResolvedValue(unpaid);
  const deps = {
    payments: { findById },
    paymentCapture: { capture },
    settlementCompliance: null,
    ...overrides,
  } as unknown as PaymentServiceDeps;
  return { deps, capture, findById };
}

describe("manual payment writes are for Bid staff only", () => {
  it.each(["client", "staff"])(
    "does not let the seller's own organisation (%s, no finance capability) mark paid",
    async (role) => {
      const { deps, capture, findById } = depsFor();
      const result = await markCapturedByAdmin(deps, "u1", role, "pay-1", "le-seller", []);
      expect(result.isErr()).toBe(true);
      expect(capture).not.toHaveBeenCalled();
      expect(findById).not.toHaveBeenCalled();
    },
  );

  it("does not let the seller's own organisation refund", async () => {
    const createRefund = vi.fn();
    const { deps } = depsFor({ stripePayments: { isConfigured: () => true, createRefund } });
    const result = await refundPayment(deps, "u1", "client", "pay-1", "le-seller", []);
    expect(result.isErr()).toBe(true);
    expect(createRefund).not.toHaveBeenCalled();
  });

  it("still lets finance staff mark paid", async () => {
    const { deps, capture } = depsFor();
    const result = await markCapturedByAdmin(deps, "u1", "staff", "pay-1", undefined, ["finance"]);
    expect(result.isOk()).toBe(true);
    expect(capture).toHaveBeenCalledOnce();
  });

  it("refuses a manual capture while the buyer is on a compliance hold", async () => {
    const evaluate = vi.fn().mockResolvedValue({ hold: true, reason: "aml_hold" });
    const { deps, capture } = depsFor({ settlementCompliance: { evaluate } });
    const result = await markCapturedByAdmin(deps, "u1", "staff", "pay-1", undefined, ["finance"]);
    expect(result.isErr()).toBe(true);
    expect(evaluate).toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });
});
