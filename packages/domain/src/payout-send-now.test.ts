import { describe, expect, it } from "vitest";
import { PAID_OUTSIDE_STRIPE_MESSAGE } from "./payout-messages.js";
import {
  PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_MINOR,
  PAY_BY_HAND_ADVICE,
  type SendNowFacts,
  evaluateSendNow,
} from "./payout-send-now.js";
import { TRANSFER_OUTCOME_UNKNOWN_PREFIX } from "./payout-transfer-attempt.js";

function facts(overrides: Partial<SendNowFacts> = {}): SendNowFacts {
  return {
    payout: { status: "scheduled", failureReason: null, netAmount: "480.00" },
    lines: [{ kind: "sale", amount: "480.00", paymentId: "pay-1" }],
    paidOutsideStripe: false,
    destination: { hasAccount: true, ready: true },
    ...overrides,
  };
}

function refusalOf(input: SendNowFacts) {
  const decision = evaluateSendNow(input);
  return decision.ok ? null : decision.refusal;
}

describe("evaluateSendNow", () => {
  it("allows one card sale below the threshold to a ready seller", () => {
    expect(evaluateSendNow(facts())).toEqual({ ok: true });
  });

  it("allows a refund line alongside the one sale", () => {
    const input = facts({
      payout: { status: "scheduled", failureReason: null, netAmount: "360.00" },
      lines: [
        { kind: "sale", amount: "480.00", paymentId: "pay-1" },
        { kind: "refund", amount: "-120.00", paymentId: null },
      ],
    });
    expect(evaluateSendNow(input)).toEqual({ ok: true });
  });

  it.each([
    "in_transit",
    "paid",
    "failed",
    "reversed",
    "clawback_pending",
    "transfer_blocked",
  ] as const)("refuses a payout that is %s", (status) => {
    const input = facts({ payout: { status, failureReason: null, netAmount: "480.00" } });
    expect(refusalOf(input)?.code).toBe("not_scheduled");
  });

  it("refuses a payout whose last transfer Stripe has not confirmed", () => {
    const input = facts({
      payout: {
        status: "scheduled",
        failureReason: `${TRANSFER_OUTCOME_UNKNOWN_PREFIX} api_error - timeout`,
        netAmount: "480.00",
      },
    });
    expect(refusalOf(input)?.code).toBe("outcome_unconfirmed");
  });

  it("allows a payout with several sales: each is paid by its own transfer", () => {
    const input = facts({
      payout: { status: "scheduled", failureReason: null, netAmount: "480.00" },
      lines: [
        { kind: "sale", amount: "300.00", paymentId: "pay-1" },
        { kind: "sale", amount: "180.00", paymentId: "pay-2" },
      ],
    });
    expect(refusalOf(input)).toBeNull();
  });

  it("refuses a payout with no sale", () => {
    expect(
      refusalOf(facts({ lines: [{ kind: "adjustment", amount: "-5.00", paymentId: null }] }))?.code,
    ).toBe("no_sale");
  });

  it("allows a net one penny below the threshold and refuses the threshold itself", () => {
    expect(PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_MINOR).toBe(1_000_000);
    expect(
      evaluateSendNow(
        facts({ payout: { status: "scheduled", failureReason: null, netAmount: "9999.99" } }),
      ),
    ).toEqual({ ok: true });
    expect(
      refusalOf(
        facts({ payout: { status: "scheduled", failureReason: null, netAmount: "10000.00" } }),
      ),
    ).toEqual({
      code: "needs_second_person",
      message:
        "Payouts at or above £10,000.00 need a second person. Pay it by bank transfer, then use Mark paid with the bank reference so it can't be paid again.",
    });
  });

  it("refuses a payout above the threshold", () => {
    const input = facts({
      payout: { status: "scheduled", failureReason: null, netAmount: "42500.00" },
    });
    expect(refusalOf(input)?.code).toBe("needs_second_person");
  });

  it("refuses a sale the buyer paid outside Stripe with the existing reason", () => {
    expect(refusalOf(facts({ paidOutsideStripe: true }))).toEqual({
      code: "paid_outside_stripe",
      message: PAID_OUTSIDE_STRIPE_MESSAGE,
    });
  });

  it("refuses a sale with no buyer payment behind it, such as a private-sale deal", () => {
    const input = facts({ lines: [{ kind: "sale", amount: "480.00", paymentId: null }] });
    expect(refusalOf(input)).toEqual({
      code: "no_source_payment",
      message:
        "This sale isn't tied to a buyer's card payment, so Stripe can't pay it from one. Pay it by bank transfer, then use Mark paid with the bank reference so it can't be paid again.",
    });
  });

  it("refuses a positive adjustment, which needs a second person", () => {
    const input = facts({
      payout: { status: "scheduled", failureReason: null, netAmount: "730.00" },
      lines: [
        { kind: "sale", amount: "480.00", paymentId: "pay-1" },
        { kind: "adjustment", amount: "250.00", paymentId: null },
      ],
    });
    expect(refusalOf(input)).toEqual({
      code: "adjustment_needs_approval",
      message:
        "Adjustment of £250.00 needs a second person to approve. Pay it by bank transfer, then use Mark paid with the bank reference so it can't be paid again.",
    });
  });

  it("refuses a positive platform credit, which is not a sale either", () => {
    const input = facts({
      payout: { status: "scheduled", failureReason: null, netAmount: "530.00" },
      lines: [
        { kind: "sale", amount: "480.00", paymentId: "pay-1" },
        { kind: "platform_credit", amount: "50.00", paymentId: null },
      ],
    });
    expect(refusalOf(input)).toEqual({
      code: "credit_needs_approval",
      message: `Credit of £50.00 needs a second person to approve. ${PAY_BY_HAND_ADVICE}`,
    });
  });

  it("allows a negative adjustment", () => {
    const input = facts({
      payout: { status: "scheduled", failureReason: null, netAmount: "455.00" },
      lines: [
        { kind: "sale", amount: "480.00", paymentId: "pay-1" },
        { kind: "adjustment", amount: "-25.00", paymentId: null },
      ],
    });
    expect(evaluateSendNow(input)).toEqual({ ok: true });
  });

  it.each(["0.00", "-20.00"])("refuses a net of %s", (netAmount) => {
    const input = facts({ payout: { status: "scheduled", failureReason: null, netAmount } });
    expect(refusalOf(input)?.code).toBe("nothing_to_pay");
  });

  it("refuses a seller with no Stripe account", () => {
    const input = facts({ destination: { hasAccount: false, ready: false } });
    expect(refusalOf(input)?.code).toBe("no_stripe_account");
  });

  it("refuses a seller whose Stripe set-up is not finished", () => {
    const input = facts({ destination: { hasAccount: true, ready: false } });
    expect(refusalOf(input)?.code).toBe("stripe_setup_incomplete");
  });

  it("names the threshold rule for a large payout with several sales", () => {
    const input = facts({
      payout: { status: "scheduled", failureReason: null, netAmount: "20000.00" },
      lines: [
        { kind: "sale", amount: "10000.00", paymentId: "pay-1" },
        { kind: "sale", amount: "10000.00", paymentId: "pay-2" },
      ],
    });
    expect(refusalOf(input)?.code).toBe("needs_second_person");
  });

  it("allows a positive adjustment once a second person has approved it", () => {
    const input = facts({
      payout: { status: "scheduled", failureReason: null, netAmount: "730.00" },
      lines: [
        { kind: "sale", amount: "480.00", paymentId: "pay-1" },
        { id: "adj-1", kind: "adjustment", amount: "250.00", paymentId: null },
      ],
      approvedLineIds: new Set(["adj-1"]),
    });
    expect(refusalOf(input)).toBeNull();
  });

  it("allows a sale whose seller repaid the refund they owed: the repayment cancels the debt", () => {
    const input = facts({
      payout: { status: "scheduled", failureReason: null, netAmount: "1000.00" },
      lines: [
        { kind: "sale", amount: "1000.00", paymentId: "pay-1" },
        { kind: "refund", amount: "-300.00", paymentId: null },
        { kind: "recovery", amount: "300.00", paymentId: null },
      ],
    });
    expect(evaluateSendNow(input)).toEqual({ ok: true });
  });

  it("refuses repaid money beyond what the seller owed, as a credit", () => {
    const input = facts({
      payout: { status: "scheduled", failureReason: null, netAmount: "1050.00" },
      lines: [
        { kind: "sale", amount: "1000.00", paymentId: "pay-1" },
        { kind: "refund", amount: "-300.00", paymentId: null },
        { kind: "recovery", amount: "350.00", paymentId: null },
      ],
    });
    expect(refusalOf(input)).toMatchObject({
      code: "credit_needs_approval",
      message: expect.stringContaining("£50.00"),
    });
  });
});
