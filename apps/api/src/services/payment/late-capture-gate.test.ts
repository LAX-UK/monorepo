import { describe, expect, it, vi } from "vitest";
import { LateCaptureGate } from "./late-capture-gate.js";

const row = {
  id: "pay-1",
  buyerId: "winner-1",
  paidByUserId: "payer-1",
  buyerLegalEntityId: "le-b",
  lotId: "lot-1",
  amount: "100.00",
};

function build(block: unknown, found: unknown = row) {
  const captureBlock = vi.fn().mockResolvedValue(block);
  const publish = vi.fn();
  const payments = {
    findById: vi.fn().mockResolvedValue(found),
    applyHeldMoneyInTransaction: vi.fn().mockResolvedValue(true),
  };
  const gate = new LateCaptureGate(
    payments as never,
    { captureBlock } as never,
    { withTx: () => ({ publish }), publish } as never,
  );
  return { gate, captureBlock, payments, publish };
}

describe("LateCaptureGate", () => {
  it("asks the shared gate about the payer and the winner", async () => {
    const { gate, captureBlock } = build(null);
    expect(await gate.blockReason("pay-1")).toBeNull();
    expect(captureBlock).toHaveBeenCalledWith({
      payerUserId: "payer-1",
      buyerLegalEntityId: "le-b",
      alsoUserIds: ["winner-1"],
    });
  });

  it("maps a hold to its reason and a refused account to finance release", async () => {
    expect(await build({ kind: "held", reason: "aml_hold" }).gate.blockReason("pay-1")).toBe(
      "aml_hold",
    );
    expect(await build({ kind: "refused" }).gate.blockReason("pay-1")).toBe(
      "finance_release_required",
    );
  });

  it("fails closed when the invoice cannot be read", async () => {
    expect(await build(null, null).gate.blockReason("pay-1")).toBe("finance_release_required");
  });

  it("moves the money to manual review and publishes the event with the reason", async () => {
    const { gate, payments, publish } = build(null);
    const ok = await gate.moveToManualReview({} as never, {
      paymentId: "pay-1",
      stripePaymentIntentId: "pi_1",
      stripeChargeId: "ch_1",
      reason: "aml_hold",
    });
    expect(ok).toBe(true);
    expect(payments.applyHeldMoneyInTransaction).toHaveBeenCalledWith({}, "pay-1", {
      stripePaymentIntentId: "pi_1",
      stripeChargeId: "ch_1",
    });
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "payment.requires_manual_review",
        payload: expect.objectContaining({ reason: "aml_hold" }),
      }),
    );
  });
});
