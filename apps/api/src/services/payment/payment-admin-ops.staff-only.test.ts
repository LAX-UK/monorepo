import { describe, expect, it, vi } from "vitest";
import { markCapturedByAdmin } from "./payment-admin-ops.js";
import { refundPayment } from "./payment-refund-ops.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";

/** An invoice with no money behind it: the case a manual mark-paid must stay inside Bid staff. */
const unpaid = {
  id: "pay-1",
  lotId: "lot-1",
  amount: "100.00",
  status: "pending",
  buyerId: "buyer-1",
  sellerLegalEntityId: "le-seller",
  stripeChargeId: null,
  stripePaymentIntentId: null,
};

/** A paid invoice with a charge: refundable by anyone who is allowed to, so refusal is authz. */
const paid = { ...unpaid, status: "captured", stripeChargeId: "ch_1" };

function depsFor(overrides: Record<string, unknown> = {}, payment: object = unpaid) {
  const capture = vi.fn().mockResolvedValue({ captured: true });
  const findById = vi.fn().mockResolvedValue(payment);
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
      const result = await markCapturedByAdmin(deps, "u1", role, "pay-1", []);
      expect(result.isErr()).toBe(true);
      expect(capture).not.toHaveBeenCalled();
      expect(findById).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["client", []],
    ["staff", ["read_only"]],
  ] as const)(
    "does not let the seller's own organisation (%s) refund a captured payment",
    async (role, staffRoles) => {
      const createRefund = vi.fn();
      const { deps, findById } = depsFor(
        { stripePayments: { isConfigured: () => true, createRefund } },
        paid,
      );
      const result = await refundPayment(deps, "u1", role, "pay-1", [...staffRoles]);
      expect(result.isErr()).toBe(true);
      expect(createRefund).not.toHaveBeenCalled();
      expect(findById).not.toHaveBeenCalled();
    },
  );

  it("still lets finance staff mark paid", async () => {
    const { deps, capture } = depsFor();
    const result = await markCapturedByAdmin(deps, "u1", "staff", "pay-1", ["finance"]);
    expect(result.isOk()).toBe(true);
    expect(capture).toHaveBeenCalledOnce();
  });

  it("refuses a manual capture while the buyer is on a compliance hold", async () => {
    const evaluate = vi.fn().mockResolvedValue({ hold: true, reason: "aml_hold" });
    const { deps, capture } = depsFor({ settlementCompliance: { evaluate } });
    const result = await markCapturedByAdmin(deps, "u1", "staff", "pay-1", ["finance"]);
    expect(result.isErr()).toBe(true);
    expect(evaluate).toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });
});

describe("manual mark-paid and payment groups", () => {
  it("refuses (409) an invoice that belongs to a payment group", async () => {
    const { deps, capture } = depsFor({}, { ...unpaid, paymentGroupId: "grp-1" });
    const result = await markCapturedByAdmin(deps, "u1", "staff", "pay-1", ["finance"]);
    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error.status).toBe(409);
    expect(capture).not.toHaveBeenCalled();
  });
});
