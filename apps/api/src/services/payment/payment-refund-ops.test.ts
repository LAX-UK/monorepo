import type { IPaymentWriteRepository, PaymentRecord } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { mockDomainEventSink } from "../../test/domain-event-sink-mock.js";
import { InMemoryPaymentRefunds } from "../../test/in-memory-payment-refunds.js";
import { refundManualReviewPayment, refundPayment } from "./payment-refund-ops.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";

const payment: PaymentRecord = {
  id: "pay-1",
  lotId: "lot-1",
  paidByUserId: "buyer-1",
  buyerLegalEntityId: "le-buyer",
  sellerLegalEntityId: "le-seller",
  amount: "100.00",
  platformFee: "5.00",
  status: "captured",
  stripePaymentIntentId: null,
  stripeChargeId: "ch_1",
  stripeRefundId: null,
  heldMoneyReceivedAt: null,
  createdAt: new Date(),
};

function setup(row: Partial<PaymentRecord> = {}, opts: { stripe?: boolean } = {}) {
  const refunds = new InMemoryPaymentRefunds();
  const createRefund = vi.fn(async (input: { amount: number }) => ({
    kind: "created" as const,
    refundId: "re_new",
    status: "succeeded",
    amountPence: input.amount,
  }));
  const publish = vi.fn().mockResolvedValue(undefined);
  const applyRefundedInTransaction = vi.fn().mockResolvedValue(true);
  const deps = {
    payments: {
      findById: vi.fn(async () => ({ ...payment, ...row })),
      findByIdInTransaction: vi.fn(async () => ({ ...payment, ...row })),
      applyRefundedInTransaction,
    } as unknown as IPaymentWriteRepository,
    paymentRefunds: refunds,
    transactionRunner: {
      runInTransaction: (fn: (tx: never) => Promise<unknown>) => fn({} as never),
    },
    domainEventSink: mockDomainEventSink(publish),
    stripePayments: opts.stripe === false ? null : { isConfigured: () => true, createRefund },
    legalEntityRepository: undefined,
    payoutAdjustments: null,
    paymentRefundReconcile: null,
    xeroPaymentRecorder: null,
  } as unknown as PaymentServiceDeps;
  return { deps, refunds, createRefund, publish, applyRefundedInTransaction };
}

const staff = ["administrator"] as never;

describe("a staff full refund", () => {
  it("returns only what is left after refunds already made", async () => {
    const { deps, refunds, createRefund } = setup();
    await refunds.recordInTransaction({} as never, {
      paymentId: "pay-1",
      idempotencyKey: "earlier",
      amountPence: 4_000,
      currency: "GBP",
      source: "card_webhook",
    });

    const result = await refundPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result.isOk()).toBe(true);
    expect(createRefund).toHaveBeenCalledWith(expect.objectContaining({ amount: 6_000 }));
    expect((await refunds.sumRefundedPence("pay-1")).pence).toBe(10_000);
  });

  it("records the amount Stripe reports for the refund, not the amount it was asked for", async () => {
    const { deps, refunds, createRefund } = setup();
    createRefund.mockResolvedValueOnce({
      kind: "created",
      refundId: "re_less",
      status: "succeeded",
      amountPence: 3_000,
    });

    const result = await refundPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result.isOk()).toBe(true);
    expect(refunds.entries.map((e) => [e.stripeRefundId, e.amountPence])).toEqual([
      ["re_less", 3_000],
    ]);
  });

  it("refuses when nothing is left to refund and does not call Stripe", async () => {
    const { deps, refunds, createRefund, applyRefundedInTransaction } = setup();
    await refunds.recordInTransaction({} as never, {
      paymentId: "pay-1",
      idempotencyKey: "earlier",
      amountPence: 10_000,
      currency: "GBP",
      source: "card_webhook",
    });

    const result = await refundPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 409 });
    expect(createRefund).not.toHaveBeenCalled();
    expect(applyRefundedInTransaction).not.toHaveBeenCalled();
    expect(refunds.entries).toHaveLength(1);
  });
});

describe("a staff full refund with a refund Stripe has not finished", () => {
  it("takes the unfinished refund off what it asks Stripe for, and records only that", async () => {
    const { deps, refunds, createRefund, applyRefundedInTransaction } = setup();
    refunds.unrecordedPence.set("pay-1", 3_000);

    const result = await refundPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result.isOk()).toBe(true);
    expect(createRefund).toHaveBeenCalledWith(expect.objectContaining({ amount: 7_000 }));
    expect(refunds.entries.map((e) => e.amountPence)).toEqual([7_000]);
    // The unfinished refund is not on the record yet, so the payment is not refunded until it is.
    expect(applyRefundedInTransaction).not.toHaveBeenCalled();
  });

  it("measures the unfinished refunds under the payment's lock", async () => {
    const { deps, refunds } = setup();

    await refundPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(refunds.calls.slice(0, 3)).toEqual(["lock:pay-1", "sum:pay-1", "unrecorded:pay-1"]);
  });

  it("refuses, without asking Stripe, when an unfinished refund already covers what is left", async () => {
    const { deps, refunds, createRefund } = setup();
    await refunds.recordInTransaction({} as never, {
      paymentId: "pay-1",
      idempotencyKey: "earlier",
      amountPence: 4_000,
      currency: "GBP",
      source: "staff",
    });
    refunds.unrecordedPence.set("pay-1", 6_000);

    const result = await refundPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 409 });
    expect(result._unsafeUnwrapErr().message).toContain("still being completed by Stripe");
    expect(createRefund).not.toHaveBeenCalled();
    expect(refunds.entries).toHaveLength(1);
  });

  it("applies the same rule to money held in manual review", async () => {
    const { deps, refunds, createRefund } = setup({ status: "requires_manual_review" });
    refunds.unrecordedPence.set("pay-1", 2_500);

    const result = await refundManualReviewPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result.isOk()).toBe(true);
    expect(createRefund).toHaveBeenCalledWith(expect.objectContaining({ amount: 7_500 }));
  });
});

describe("refunding a manual-review payment", () => {
  const review = { status: "requires_manual_review" as const };

  it("refuses a payment with no charge and records no refund", async () => {
    const { deps, refunds, createRefund, publish, applyRefundedInTransaction } = setup({
      ...review,
      stripeChargeId: null,
    });

    const result = await refundManualReviewPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 409 });
    expect(createRefund).not.toHaveBeenCalled();
    expect(applyRefundedInTransaction).not.toHaveBeenCalled();
    expect(refunds.entries).toEqual([]);
    expect(publish).not.toHaveBeenCalled();
  });

  it("refuses an invoice that only had a checkout opened (a PaymentIntent, no money) and calls no Stripe refund", async () => {
    for (const stripeChargeId of [null, ""]) {
      const { deps, refunds, createRefund, applyRefundedInTransaction } = setup({
        ...review,
        stripeChargeId,
        stripePaymentIntentId: "pi_opened",
      });

      const result = await refundManualReviewPayment(deps, "admin-1", "staff", "pay-1", staff);

      expect(result._unsafeUnwrapErr()).toMatchObject({ status: 409 });
      expect(createRefund).not.toHaveBeenCalled();
      expect(applyRefundedInTransaction).not.toHaveBeenCalled();
      expect(refunds.entries).toEqual([]);
    }
  });

  it("refunds through the PaymentIntent when a bank transfer delivered the money", async () => {
    const { deps, createRefund } = setup({
      ...review,
      stripeChargeId: null,
      stripePaymentIntentId: "pi_transfer",
      transferReceivedPence: 5_000,
    });

    const result = await refundManualReviewPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result.isOk()).toBe(true);
    expect(createRefund).toHaveBeenCalledWith(
      expect.objectContaining({ paymentIntentId: "pi_transfer" }),
    );
  });

  it("refunds only what the transfer delivered when it covers part of the invoice", async () => {
    const { deps, refunds, createRefund } = setup({
      ...review,
      stripeChargeId: null,
      stripePaymentIntentId: "pi_transfer",
      transferReceivedPence: 5_000,
    });

    const result = await refundManualReviewPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result.isOk()).toBe(true);
    expect(createRefund).toHaveBeenCalledWith(expect.objectContaining({ amount: 5_000 }));
    expect((await refunds.sumRefundedPence("pay-1")).pence).toBe(5_000);
  });

  it("refunds only what is left of what the transfer delivered after an earlier refund", async () => {
    const { deps, refunds, createRefund } = setup({
      ...review,
      stripeChargeId: null,
      stripePaymentIntentId: "pi_transfer",
      transferReceivedPence: 5_000,
    });
    await refunds.recordInTransaction({} as never, {
      paymentId: "pay-1",
      idempotencyKey: "earlier",
      amountPence: 2_000,
      currency: "GBP",
      source: "staff",
    });

    const result = await refundManualReviewPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result.isOk()).toBe(true);
    expect(createRefund).toHaveBeenCalledWith(expect.objectContaining({ amount: 3_000 }));
    expect((await refunds.sumRefundedPence("pay-1")).pence).toBe(5_000);
  });

  it("refuses with the other-currency wording, before Stripe, when another currency is on the record", async () => {
    const { deps, refunds, createRefund } = setup(review);
    await refunds.recordInTransaction({} as never, {
      paymentId: "pay-1",
      idempotencyKey: "usd",
      amountPence: 1_000,
      currency: "USD",
      source: "card_webhook",
    });

    const result = await refundManualReviewPayment(deps, "admin-1", "staff", "pay-1", staff);

    const error = result._unsafeUnwrapErr();
    expect(error.status).toBe(409);
    expect(error.message).toMatch(/different currency/);
    expect(error.message).not.toMatch(/already fully refunded/);
    expect(createRefund).not.toHaveBeenCalled();
  });

  it("refuses when Stripe is not configured and records no refund", async () => {
    const { deps, refunds, applyRefundedInTransaction } = setup(review, { stripe: false });

    const result = await refundManualReviewPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 503 });
    expect(applyRefundedInTransaction).not.toHaveBeenCalled();
    expect(refunds.entries).toEqual([]);
  });

  it("refunds the charge for what is left and records exactly that", async () => {
    const { deps, refunds, createRefund } = setup(review);
    await refunds.recordInTransaction({} as never, {
      paymentId: "pay-1",
      idempotencyKey: "earlier",
      amountPence: 2_500,
      currency: "GBP",
      source: "card_webhook",
    });

    const result = await refundManualReviewPayment(deps, "admin-1", "staff", "pay-1", staff);

    expect(result.isOk()).toBe(true);
    expect(createRefund).toHaveBeenCalledWith(expect.objectContaining({ amount: 7_500 }));
    expect((await refunds.sumRefundedPence("pay-1")).pence).toBe(10_000);
  });
});
