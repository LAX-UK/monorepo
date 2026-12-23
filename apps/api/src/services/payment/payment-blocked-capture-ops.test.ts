import type { BlockedCapture, PaymentRecord } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { InMemoryPaymentRefunds } from "../../test/in-memory-payment-refunds.js";
import { refundBlockedCapture, reinstateBlockedCapture } from "./payment-blocked-capture-ops.js";

const FINANCE = ["finance"] as never;

const blocked: BlockedCapture = {
  paymentId: "pay-1",
  stripePaymentIntentId: "pi_1",
  stripeChargeId: "ch_1",
  amountCents: 125_000,
  blockedAt: new Date("2026-11-02T10:00:00Z"),
};

function payment(over: Partial<PaymentRecord> = {}): PaymentRecord {
  return {
    id: "pay-1",
    lotId: "lot-1",
    amount: "1250.00",
    platformFee: "0.00",
    stripePaymentIntentId: "pi_1",
    stripeChargeId: null,
    stripeRefundId: null,
    status: "cancelled",
    createdAt: new Date("2026-10-20T10:00:00Z"),
    sellerLegalEntityId: "seller-1",
    heldMoneyReceivedAt: null,
    ...over,
  };
}

function setup(
  over: {
    payment?: PaymentRecord | null;
    blocked?: BlockedCapture | null;
    voided?: boolean;
    applied?: boolean;
    captureBlock?: unknown;
  } = {},
) {
  const publish = vi.fn().mockResolvedValue(undefined);
  const payments = {
    findById: vi.fn().mockResolvedValue("payment" in over ? over.payment : payment()),
    findBlockedCapture: vi.fn().mockResolvedValue("blocked" in over ? over.blocked : blocked),
    isVoidedByBuyerDefault: vi.fn().mockResolvedValue(over.voided === true),
    isBlockedMoneyAppliedInTransaction: vi.fn().mockResolvedValue(over.applied === true),
    applyReopenedFromCancelledInTransaction: vi.fn().mockResolvedValue(true),
    applyRefundedFromCancelledInTransaction: vi.fn().mockResolvedValue(true),
    updateStatus: vi.fn().mockResolvedValue(undefined),
  };
  const paymentCapture = { capture: vi.fn().mockResolvedValue({ captured: true }) };
  const stripePayments = {
    isConfigured: () => true,
    createRefund: vi.fn().mockResolvedValue({ kind: "created", refundId: "re_1" }),
  };
  const paymentRefunds = new InMemoryPaymentRefunds();
  const report = vi.fn();
  const paymentEligibility = { captureBlock: vi.fn().mockResolvedValue(over.captureBlock ?? null) };
  const deps = {
    payments,
    paymentEligibility,
    paymentRefunds,
    checkoutOrchestratorDeps: { errorReporter: { report } },
    paymentCapture,
    stripePayments,
    transactionRunner: { runInTransaction: vi.fn((fn: (tx: unknown) => unknown) => fn({})) },
    domainEventSink: { withTx: () => ({ publish }) },
  } as never;
  return {
    deps,
    payments,
    paymentCapture,
    stripePayments,
    publish,
    paymentRefunds,
    paymentEligibility,
    report,
  };
}

describe("reinstateBlockedCapture", () => {
  it("refuses anyone without finance write access", async () => {
    const { deps, payments } = setup();
    const result = await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", [
      "client_services",
    ] as never);
    expect(result._unsafeUnwrapErr().status).toBe(403);
    expect(payments.findById).not.toHaveBeenCalled();
  });

  it("reopens the cancelled payment and records the capture Stripe already took", async () => {
    const { deps, payments, paymentCapture } = setup();
    const result = await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
    expect(result.isOk()).toBe(true);
    expect(payments.applyReopenedFromCancelledInTransaction).toHaveBeenCalledOnce();
    expect(paymentCapture.capture).toHaveBeenCalledWith({
      paymentId: "pay-1",
      via: "admin_manual",
      stripeChargeId: "ch_1",
      stripePaymentIntentId: "pi_1",
      actorUserId: "admin-1",
      requireApply: true,
    });
  });

  it("does not capture money from a payer on an AML hold or sanctions block", async () => {
    const { deps, payments, paymentCapture } = setup({
      captureBlock: { kind: "held", reason: "aml_hold" },
      payment: payment({ buyerLegalEntityId: "le-1", buyerId: "buyer-1" } as never),
    });
    const result = await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
    const error = result._unsafeUnwrapErr();
    expect(error.status).toBe(403);
    expect(error.message).toContain("compliance hold");
    expect(payments.applyReopenedFromCancelledInTransaction).not.toHaveBeenCalled();
    expect(paymentCapture.capture).not.toHaveBeenCalled();
  });

  it("refuses when the payer's account cannot pay yet", async () => {
    const { deps, paymentCapture } = setup({
      captureBlock: { kind: "refused", reason: "organisation_closed" },
      payment: payment({ buyerLegalEntityId: "le-1", buyerId: "buyer-1" } as never),
    });
    const result = await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
    expect(result._unsafeUnwrapErr().status).toBe(409);
    expect(paymentCapture.capture).not.toHaveBeenCalled();
  });

  it("asks the shared capture gate about the payer and the winner", async () => {
    const { deps, paymentEligibility } = setup({
      payment: payment({
        buyerLegalEntityId: "le-1",
        buyerId: "buyer-1",
        paidByUserId: "payer-1",
      } as never),
    });
    await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
    expect(paymentEligibility.captureBlock).toHaveBeenCalledWith({
      payerUserId: "payer-1",
      buyerLegalEntityId: "le-1",
      alsoUserIds: ["buyer-1"],
    });
  });

  it("never reinstates a payment whose sale a buyer default cancelled", async () => {
    const { deps, payments, paymentCapture } = setup({ voided: true });
    const result = await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
    expect(result._unsafeUnwrapErr().message).toContain("Refund the payment instead");
    expect(payments.applyReopenedFromCancelledInTransaction).not.toHaveBeenCalled();
    expect(paymentCapture.capture).not.toHaveBeenCalled();
  });

  it("does nothing when the payment is already captured", async () => {
    const { deps, paymentCapture } = setup({ payment: payment({ status: "captured" }) });
    const result = await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
    expect(result.isOk()).toBe(true);
    expect(paymentCapture.capture).not.toHaveBeenCalled();
  });

  it.each(["pending", "refunded", "requires_manual_review"] as const)(
    "refuses a %s payment: it is not closed",
    async (status) => {
      const { deps } = setup({ payment: payment({ status }) });
      const result = await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
      expect(result._unsafeUnwrapErr().status).toBe(409);
    },
  );

  it("refuses a cancelled payment Stripe never took money for", async () => {
    const { deps, payments } = setup({ blocked: null });
    const result = await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
    expect(result._unsafeUnwrapErr().status).toBe(409);
    expect(payments.applyReopenedFromCancelledInTransaction).not.toHaveBeenCalled();
  });

  it("points to a refund when the buyer already started a newer payment for the lot", async () => {
    const { deps, payments, paymentCapture } = setup();
    payments.applyReopenedFromCancelledInTransaction.mockRejectedValue({ code: "23505" });
    const result = await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
    const error = result._unsafeUnwrapErr();
    expect(error.status).toBe(409);
    expect(error.message).toMatch(/Refund this one instead/);
    expect(paymentCapture.capture).not.toHaveBeenCalled();
  });

  it("puts the payment back as cancelled when recording the capture fails", async () => {
    const { deps, payments, paymentCapture } = setup();
    payments.findById
      .mockResolvedValueOnce(payment())
      .mockResolvedValue(payment({ status: "pending" }));
    paymentCapture.capture.mockRejectedValue(new Error("not applied"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
    expect(result._unsafeUnwrapErr().status).toBe(500);
    expect(payments.updateStatus).toHaveBeenCalledWith("pay-1", "cancelled");
    log.mockRestore();
  });

  it("leaves a payment that was captured alone when the capture call still fails", async () => {
    const { deps, payments, paymentCapture } = setup();
    payments.findById
      .mockResolvedValueOnce(payment())
      .mockResolvedValue(payment({ status: "captured" }));
    paymentCapture.capture.mockRejectedValue(new Error("late failure"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await reinstateBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE);
    expect(payments.updateStatus).not.toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("refundBlockedCapture", () => {
  it("refuses anyone without finance write access", async () => {
    const { deps, stripePayments } = setup();
    const result = await refundBlockedCapture(
      deps,
      "admin-1",
      "staff",
      "pay-1",
      ["client_services"] as never,
      "Buyer paid twice",
    );
    expect(result._unsafeUnwrapErr().status).toBe(403);
    expect(stripePayments.createRefund).not.toHaveBeenCalled();
  });

  it("refunds the charge Stripe took and marks the payment refunded with the reason", async () => {
    const { deps, payments, stripePayments, publish } = setup();
    const result = await refundBlockedCapture(
      deps,
      "admin-1",
      "staff",
      "pay-1",
      FINANCE,
      "Checkout closed before payment arrived",
    );
    expect(result.isOk()).toBe(true);
    expect(stripePayments.createRefund).toHaveBeenCalledWith({
      chargeId: "ch_1",
      amount: 125_000,
      reason: "requested_by_customer",
      paymentId: "pay-1",
    });
    expect(payments.applyRefundedFromCancelledInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      "pay-1",
      "re_1",
    );
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "payment.refunded",
        actorUserId: "admin-1",
        payload: expect.objectContaining({
          stripeRefundId: "re_1",
          staffReason: "Checkout closed before payment arrived",
        }),
      }),
    );
  });

  it("records the refund of what Stripe took, keyed like its payout line, with the Stripe refund id kept", async () => {
    const { deps, paymentRefunds } = setup();
    await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    expect(paymentRefunds.entries).toEqual([
      {
        paymentId: "pay-1",
        idempotencyKey: "blocked_capture_refund:pay-1",
        stripeRefundId: "re_1",
        amountPence: 125_000,
        currency: "GBP",
        source: "blocked_capture",
      },
    ]);
  });

  it("keys the record by the payment when Stripe gave no refund id, and records it once", async () => {
    const { deps, stripePayments, paymentRefunds } = setup();
    stripePayments.createRefund.mockResolvedValue({ kind: "already_refunded" });
    await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    expect(paymentRefunds.entries.map((e) => e.idempotencyKey)).toEqual([
      "blocked_capture_refund:pay-1",
    ]);
  });

  it("records the payment amount when the blocked capture holds none", async () => {
    const { deps, stripePayments, paymentRefunds } = setup({
      blocked: { ...blocked, amountCents: 0 },
    });
    await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    expect(stripePayments.createRefund).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 125_000 }),
    );
    expect(paymentRefunds.entries[0]?.amountPence).toBe(125_000);
  });

  it("refuses to refund money that now pays the new invoice, and never asks Stripe", async () => {
    const { deps, stripePayments } = setup({ applied: true });
    const result = await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    expect(result._unsafeUnwrapErr()).toMatchObject({
      status: 409,
      message: "This money now pays the new invoice. Check that the refund shows on that invoice.",
    });
    expect(stripePayments.createRefund).not.toHaveBeenCalled();
  });

  it("takes the payment lock to check, and lets it go before asking Stripe", async () => {
    const { deps, stripePayments, payments, paymentRefunds } = setup();
    const order: string[] = [];
    paymentRefunds.lockPaymentInTransaction = async (_tx, id) => {
      order.push(`lock:${id}`);
      return true;
    };
    payments.isBlockedMoneyAppliedInTransaction.mockImplementation(async () => {
      order.push("check");
      return false;
    });
    stripePayments.createRefund.mockImplementation(async () => {
      order.push("stripe");
      return { kind: "created", refundId: "re_1" };
    });
    await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    expect(order).toEqual(["lock:pay-1", "check", "stripe", "lock:pay-1", "check"]);
  });

  it("records nothing on the old payment when a re-invoice applies the money before the save", async () => {
    const { deps, payments, stripePayments, paymentRefunds, publish, report } = setup();
    // Not applied when checked before Stripe; applied by the time the save takes the lock.
    payments.isBlockedMoneyAppliedInTransaction
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const result = await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    expect(stripePayments.createRefund).toHaveBeenCalledOnce();
    expect(result._unsafeUnwrapErr().status).toBe(409);
    expect(payments.applyRefundedFromCancelledInTransaction).not.toHaveBeenCalled();
    expect(paymentRefunds.entries).toEqual([]);
    expect(publish).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ code: "blocked_capture_refund_after_reinvoice", status: 409 }),
    );
  });

  it("records nothing when the payment was no longer closed in the transaction", async () => {
    const { deps, payments, paymentRefunds } = setup();
    payments.applyRefundedFromCancelledInTransaction.mockResolvedValue(false);
    await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    expect(paymentRefunds.entries).toEqual([]);
  });

  it("refuses before asking Stripe when the refund record is not wired", async () => {
    const { deps, stripePayments } = setup();
    const result = await refundBlockedCapture(
      { ...(deps as object), paymentRefunds: null } as never,
      "admin-1",
      "staff",
      "pay-1",
      FINANCE,
      "x",
    );
    expect(result._unsafeUnwrapErr().status).toBe(500);
    expect(stripePayments.createRefund).not.toHaveBeenCalled();
  });

  it("does not refund twice", async () => {
    const { deps, stripePayments } = setup({ payment: payment({ status: "refunded" }) });
    const result = await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    expect(result.isOk()).toBe(true);
    expect(stripePayments.createRefund).not.toHaveBeenCalled();
  });

  it("refuses a payment that is not closed, or that took no money", async () => {
    const open = setup({ payment: payment({ status: "pending" }) });
    expect(
      (
        await refundBlockedCapture(open.deps, "admin-1", "staff", "pay-1", FINANCE, "x")
      )._unsafeUnwrapErr().status,
    ).toBe(409);
    const none = setup({ blocked: null });
    expect(
      (
        await refundBlockedCapture(none.deps, "admin-1", "staff", "pay-1", FINANCE, "x")
      )._unsafeUnwrapErr().status,
    ).toBe(409);
    expect(none.stripePayments.createRefund).not.toHaveBeenCalled();
  });

  it("cannot refund without a recorded charge", async () => {
    const { deps, stripePayments } = setup({
      blocked: { ...blocked, stripeChargeId: null },
      payment: payment({ stripeChargeId: null }),
    });
    const result = await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    expect(result._unsafeUnwrapErr().status).toBe(400);
    expect(stripePayments.createRefund).not.toHaveBeenCalled();
  });

  it("reports a ledger failure after Stripe refunded, so finance can reconcile", async () => {
    const { deps, payments } = setup();
    payments.applyRefundedFromCancelledInTransaction.mockRejectedValue(new Error("db down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await refundBlockedCapture(deps, "admin-1", "staff", "pay-1", FINANCE, "x");
    expect(result._unsafeUnwrapErr().message).toMatch(/Reconcile manually/);
    log.mockRestore();
  });
});
