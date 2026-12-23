import { describe, expect, it } from "vitest";
import { paymentRefundablePence, refundCapPence } from "./direct-bank-refund-payment.js";

describe("what a payment can give back by bank", () => {
  const basis = { receivedPence: 1000, otherRefundsPence: 0, movedToReinvoicePence: 0 };

  it("is the money received less other refunds and what a re-invoice took", () => {
    expect(paymentRefundablePence(basis)).toBe(1000);
    expect(paymentRefundablePence({ ...basis, otherRefundsPence: 300 })).toBe(700);
    expect(paymentRefundablePence({ ...basis, movedToReinvoicePence: 400 })).toBe(600);
    expect(
      paymentRefundablePence({
        receivedPence: 1000,
        otherRefundsPence: 600,
        movedToReinvoicePence: 600,
      }),
    ).toBe(0);
  });

  it("caps a 4,500 credit note at the 1,000 actually received", () => {
    expect(refundCapPence(4500, basis)).toBe(1000);
  });

  it("is the credit note's share when that is the smaller", () => {
    expect(refundCapPence(250, basis)).toBe(250);
    expect(refundCapPence(-5, basis)).toBe(0);
  });
});
