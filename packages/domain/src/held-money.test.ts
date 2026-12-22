import { describe, expect, it } from "vitest";
import {
  heldMoneyRefundablePence,
  intentShowsNoMoneyReceived,
  invoiceHoldsMoney,
  paymentRefundLeftPence,
  refundableAfterRefunds,
} from "./held-money.js";

const money = (stripeChargeId: string | null, transferReceivedPence = 0) => ({
  stripeChargeId,
  transferReceivedPence,
});

describe("invoiceHoldsMoney", () => {
  it("is money when a charge or a bank transfer is recorded, and not for a PaymentIntent alone", () => {
    expect(invoiceHoldsMoney(money("ch_1"))).toBe(true);
    expect(invoiceHoldsMoney(money(null, 1))).toBe(true);
    expect(invoiceHoldsMoney(money(null))).toBe(false);
    expect(invoiceHoldsMoney(money(""))).toBe(false);
  });

  it("is money when money was marked as applied to the held row, with no charge id", () => {
    const marked = { ...money(null), heldMoneyReceivedAt: new Date("2026-12-01T10:00:00Z") };
    expect(invoiceHoldsMoney(marked)).toBe(true);
    expect(invoiceHoldsMoney({ ...money(null), heldMoneyReceivedAt: null })).toBe(false);
  });
});

describe("refundableAfterRefunds", () => {
  it("computes what a refund may still return, never below zero", () => {
    expect(refundableAfterRefunds(10_000, 4_000)).toBe(6_000);
    expect(refundableAfterRefunds(10_000, 12_000)).toBe(0);
  });
});

describe("heldMoneyRefundablePence", () => {
  it("returns what is left of the payment when a charge holds the money", () => {
    expect(heldMoneyRefundablePence(money("ch_1"), 10_000, 0)).toBe(10_000);
    expect(heldMoneyRefundablePence(money("ch_1"), 6_000, 4_000)).toBe(6_000);
  });

  it("caps a refund with no charge at what the bank transfer delivered", () => {
    for (const stripeChargeId of [null, ""]) {
      expect(heldMoneyRefundablePence(money(stripeChargeId, 5_000), 10_000, 0)).toBe(5_000);
    }
  });

  it("takes what was already refunded off what the transfer delivered", () => {
    expect(heldMoneyRefundablePence(money(null, 5_000), 7_000, 3_000)).toBe(2_000);
    expect(heldMoneyRefundablePence(money(null, 5_000), 5_000, 5_000)).toBe(0);
    // More refunded than arrived: nothing is left, never a negative amount.
    expect(heldMoneyRefundablePence(money(null, 5_000), 2_000, 6_000)).toBe(0);
  });

  it("never exceeds what is left of the payment, and never goes below zero", () => {
    expect(heldMoneyRefundablePence(money(null, 5_000), 2_000, 0)).toBe(2_000);
    expect(heldMoneyRefundablePence(money(null, 0), 2_000, 0)).toBe(0);
  });
});

describe("paymentRefundLeftPence", () => {
  it("is the captured amount less the refunds for a captured payment, held money or not", () => {
    expect(paymentRefundLeftPence({ status: "captured", ...money(null) }, 10_000, 4_000)).toBe(
      6_000,
    );
    expect(paymentRefundLeftPence({ status: "captured", ...money("ch_1") }, 10_000, 10_000)).toBe(
      0,
    );
  });

  it("limits money in review to what arrived, so a part transfer is refunded for that part", () => {
    const review = { status: "requires_manual_review", ...money(null, 4_000) };
    expect(paymentRefundLeftPence(review, 10_000, 0)).toBe(4_000);
    expect(paymentRefundLeftPence(review, 10_000, 1_500)).toBe(2_500);
    expect(paymentRefundLeftPence(review, 10_000, 4_000)).toBe(0);
  });
});

describe("intentShowsNoMoneyReceived", () => {
  it("is no money only with nothing received and a status where none is moving", () => {
    expect(
      intentShowsNoMoneyReceived({ status: "requires_payment_method", amountReceived: 0 }),
    ).toBe(true);
    expect(intentShowsNoMoneyReceived({ status: "canceled", amountReceived: 0 })).toBe(true);
    for (const status of ["succeeded", "processing", "requires_capture"]) {
      expect(intentShowsNoMoneyReceived({ status, amountReceived: 0 })).toBe(false);
    }
    expect(intentShowsNoMoneyReceived({ status: "requires_action", amountReceived: 1 })).toBe(
      false,
    );
  });
});
