import { describe, expect, it } from "vitest";
import {
  type CapturedPaymentWithoutEvent,
  reportCapturedWithoutEvent,
} from "./report-captured-payments-without-event.plan.js";

const row = (
  paymentId: string,
  facts: Partial<Omit<CapturedPaymentWithoutEvent, "paymentId">> = {},
): CapturedPaymentWithoutEvent => ({
  paymentId,
  hasClearedAt: false,
  hasBankTransferEvent: false,
  hasStripeReference: false,
  ...facts,
});

describe("reporting captured payments with no capture event", () => {
  it("counts them, and how many have a recorded clearance time to date them from", () => {
    expect(
      reportCapturedWithoutEvent([row("p-1", { hasClearedAt: true }), row("p-2"), row("p-3")]),
    ).toEqual({
      total: 3,
      withClearedAt: 1,
      withoutAnyDate: 2,
      paymentIds: ["p-1", "p-2", "p-3"],
      stripeAndBankTransfer: { count: 0, paymentIds: [] },
    });
  });

  it("does not count a payment a recorded bank transfer dates, and lists one that also has a Stripe reference", () => {
    expect(
      reportCapturedWithoutEvent([
        row("p-bank", { hasBankTransferEvent: true }),
        row("p-both", { hasBankTransferEvent: true, hasStripeReference: true }),
        row("p-stripe", { hasStripeReference: true }),
      ]),
    ).toEqual({
      total: 1,
      withClearedAt: 0,
      withoutAnyDate: 1,
      paymentIds: ["p-stripe"],
      stripeAndBankTransfer: { count: 1, paymentIds: ["p-both"] },
    });
  });

  it("reports nothing when every captured payment is dated", () => {
    expect(reportCapturedWithoutEvent([])).toEqual({
      total: 0,
      withClearedAt: 0,
      withoutAnyDate: 0,
      paymentIds: [],
      stripeAndBankTransfer: { count: 0, paymentIds: [] },
    });
  });
});
