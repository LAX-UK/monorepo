import { describe, expect, it, vi } from "vitest";
import { releaseManualReviewForCapture } from "./payment-admin-ops.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";

const reviewed = {
  id: "pay-1",
  lotId: "lot-1",
  amount: "100.00",
  status: "requires_manual_review",
  buyerId: "buyer-1",
  sellerLegalEntityId: "le-s",
};

const TX = { marker: "transaction" };

function depsFor(
  row: Record<string, unknown>,
  extendAfterHold = vi.fn().mockResolvedValue(true),
  captureBlock = vi.fn().mockResolvedValue(null),
) {
  const capture = vi.fn().mockResolvedValue({ captured: true });
  const applyReleasedFromManualReviewInTransaction = vi.fn().mockResolvedValue(true);
  const deps = {
    payments: {
      findById: vi.fn().mockResolvedValue(row),
      applyReleasedFromManualReviewInTransaction,
      updateStatus: vi.fn(),
    },
    settlementCompliance: null,
    paymentCapture: { capture },
    transactionRunner: { runInTransaction: async (fn: (tx: never) => unknown) => fn(TX as never) },
    domainEventSink: { withTx: () => ({ publish: vi.fn() }), publish: vi.fn() },
    invoiceDueDates: { extendAfterHold },
    paymentEligibility: { captureBlock },
    paymentTierPolicy: { exceedsOnlineLimit: () => false },
  } as unknown as PaymentServiceDeps;
  return {
    deps,
    capture,
    applyReleasedFromManualReviewInTransaction,
    extendAfterHold,
    captureBlock,
  };
}

describe("releaseManualReviewForCapture", () => {
  const orgInvoice = {
    ...reviewed,
    buyerLegalEntityId: "le-b",
    paidByUserId: "payer-1",
    stripePaymentIntentId: "pi_1",
    stripeChargeId: "ch_1",
  };

  it("refuses to capture when the lot's winner is on a hold, though the payer is clear", async () => {
    const captureBlock = vi.fn().mockResolvedValue({ kind: "held", reason: "aml_hold" });
    const { deps, capture } = depsFor(orgInvoice, undefined, captureBlock);
    const result = await releaseManualReviewForCapture(deps, "finance-1", "staff", "pay-1", [
      "finance",
    ]);
    expect(result._unsafeUnwrapErr()).toMatchObject({
      status: 403,
      code: "payment_release_blocked_aml_hold",
    });
    expect(captureBlock).toHaveBeenCalledWith({
      payerUserId: "payer-1",
      buyerLegalEntityId: "le-b",
      alsoUserIds: ["buyer-1"],
    });
    expect(capture).not.toHaveBeenCalled();
  });

  it("refuses to capture for an account that cannot pay (409)", async () => {
    const captureBlock = vi.fn().mockResolvedValue({ kind: "refused" });
    const { deps, capture } = depsFor(orgInvoice, undefined, captureBlock);
    const result = await releaseManualReviewForCapture(deps, "finance-1", "staff", "pay-1", [
      "finance",
    ]);
    expect(result._unsafeUnwrapErr()).toMatchObject({
      status: 409,
      code: "payment_release_blocked_account",
    });
    expect(capture).not.toHaveBeenCalled();
  });

  it("captures when the shared gate has no block", async () => {
    const { deps, capture } = depsFor(orgInvoice);
    const result = await releaseManualReviewForCapture(deps, "finance-1", "staff", "pay-1", [
      "finance",
    ]);
    expect(result.isOk()).toBe(true);
    expect(capture).toHaveBeenCalled();
  });

  it("captures money that arrived while the account was held, instead of asking for it again", async () => {
    const { deps, capture, applyReleasedFromManualReviewInTransaction } = depsFor({
      ...reviewed,
      stripePaymentIntentId: "pi_1",
      stripeChargeId: "ch_1",
    });
    const result = await releaseManualReviewForCapture(deps, "finance-1", "staff", "pay-1", [
      "finance",
    ]);
    expect(result.isOk()).toBe(true);
    expect(capture).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "pay-1",
        via: "admin_manual",
        stripePaymentIntentId: "pi_1",
        stripeChargeId: "ch_1",
        requireApply: true,
      }),
    );
    expect(applyReleasedFromManualReviewInTransaction).not.toHaveBeenCalled();
  });

  it("with no money taken, releases the invoice so the buyer can pay", async () => {
    const { deps, capture, applyReleasedFromManualReviewInTransaction } = depsFor(reviewed);
    await releaseManualReviewForCapture(deps, "finance-1", "staff", "pay-1", ["finance"]);
    expect(capture).not.toHaveBeenCalled();
    expect(applyReleasedFromManualReviewInTransaction).toHaveBeenCalled();
  });

  it("moves the invoice's due date to the term counted from the release", async () => {
    const { deps, extendAfterHold } = depsFor({ ...reviewed, invoiceId: "inv-1" });
    await releaseManualReviewForCapture(deps, "finance-1", "staff", "pay-1", ["finance"]);
    // It joins the release's own transaction.
    expect(extendAfterHold).toHaveBeenCalledWith("inv-1", expect.any(Date), TX);
  });

  it("leaves the due date alone when money was already taken and is captured instead", async () => {
    const { deps, extendAfterHold } = depsFor({
      ...reviewed,
      invoiceId: "inv-1",
      stripePaymentIntentId: "pi_1",
      stripeChargeId: "ch_1",
    });
    await releaseManualReviewForCapture(deps, "finance-1", "staff", "pay-1", ["finance"]);
    expect(extendAfterHold).not.toHaveBeenCalled();
  });

  it("does not release the invoice when its due date cannot be moved: both happen or neither", async () => {
    const { deps } = depsFor(
      { ...reviewed, invoiceId: "inv-1" },
      vi.fn().mockRejectedValue(new Error("db down")),
    );
    await expect(
      releaseManualReviewForCapture(deps, "finance-1", "staff", "pay-1", ["finance"]),
    ).rejects.toThrow("db down");
  });

  it("without a transaction to join, a failed move is logged and the release stands", async () => {
    const { deps } = depsFor(
      { ...reviewed, invoiceId: "inv-1" },
      vi.fn().mockRejectedValue(new Error("db down")),
    );
    (deps as unknown as { transactionRunner: undefined }).transactionRunner = undefined;
    const result = await releaseManualReviewForCapture(deps, "finance-1", "staff", "pay-1", [
      "finance",
    ]);
    expect(result.isOk()).toBe(true);
    expect(deps.payments.updateStatus).toHaveBeenCalledWith("pay-1", "pending");
  });
});
