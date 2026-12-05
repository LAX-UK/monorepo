import { describe, expect, it } from "vitest";
import {
  type ReadinessFacts,
  type ReadinessLine,
  type ReadinessReasonCode,
  payoutReadiness,
} from "./payout-readiness.js";
import { PAID_OUTSIDE_STRIPE_REASON } from "./payout-send-now.js";
import { TRANSFER_OUTCOME_UNKNOWN_PREFIX } from "./payout-transfer-attempt.js";

const settings = { fourEyesThresholdMinor: 1_000_000 };

function line(overrides: Partial<ReadinessLine> = {}): ReadinessLine {
  return {
    id: "line-1",
    kind: "sale",
    amountMinor: 50_000,
    lotLabel: "lot 17",
    disputeOpen: false,
    refundInFlight: false,
    termsHeldReason: null,
    paidOutsideStripe: false,
    approved: false,
    ...overrides,
  };
}

function facts(overrides: Partial<ReadinessFacts> = {}): ReadinessFacts {
  return {
    status: "scheduled",
    failureReason: null,
    netMinor: 50_000,
    lines: [line()],
    destination: { hasAccount: true, ready: true },
    paymentApproved: false,
    ...overrides,
  };
}

function codes(input: ReadinessFacts, mode: "stripe" | "outside_stripe" = "stripe") {
  const result = payoutReadiness(input, settings, mode);
  return result.ready ? [] : result.reasons.map((reason) => reason.code);
}

describe("payoutReadiness", () => {
  it("is ready when every check passes, in either mode", () => {
    expect(payoutReadiness(facts(), settings, "stripe")).toEqual({ ready: true });
    expect(payoutReadiness(facts(), settings, "outside_stripe")).toEqual({ ready: true });
  });

  it("defaults to paying with Stripe", () => {
    expect(
      payoutReadiness(facts({ destination: { hasAccount: false, ready: false } }), settings).ready,
    ).toBe(false);
  });

  it.each<[string, Partial<ReadinessFacts>, ReadinessReasonCode]>([
    ["open dispute", { lines: [line({ disputeOpen: true })] }, "dispute_open"],
    [
      "held sale",
      { lines: [line({ termsHeldReason: "seller agreement not signed" })] },
      "sale_held",
    ],
    ["zero net", { netMinor: 0 }, "nothing_to_pay"],
    ["negative net", { netMinor: -30_000 }, "nothing_to_pay"],
    [
      "no Stripe account",
      { destination: { hasAccount: false, ready: false } },
      "no_stripe_account",
    ],
    [
      "Stripe set-up unfinished",
      { destination: { hasAccount: true, ready: false } },
      "stripe_setup_incomplete",
    ],
    [
      "buyer paid outside Stripe",
      { lines: [line({ paidOutsideStripe: true })] },
      "paid_outside_stripe",
    ],
    ["refund in flight", { lines: [line({ refundInFlight: true })] }, "refund_in_flight"],
    [
      "unapproved positive adjustment",
      { lines: [line(), line({ id: "adj", kind: "adjustment", amountMinor: 25_000 })] },
      "adjustment_not_approved",
    ],
    ["approval needed at the threshold", { netMinor: 1_000_000 }, "approval_needed"],
    ["not open", { status: "sending" }, "not_open"],
    [
      "unknown outcome",
      { failureReason: `${TRANSFER_OUTCOME_UNKNOWN_PREFIX} api_error - boom` },
      "not_open",
    ],
  ])("is waiting on %s", (_name, overrides, code) => {
    expect(codes(facts(overrides))).toContain(code);
  });

  it("explains each reason in the words staff read", () => {
    const result = payoutReadiness(
      facts({
        netMinor: -30_000,
        lines: [
          line({ disputeOpen: true }),
          line({ id: "l2", lotLabel: "lot 3", termsHeldReason: "seller agreement not signed" }),
          line({ id: "l3", lotLabel: "lot 9", refundInFlight: true }),
          line({ id: "l4", kind: "adjustment", amountMinor: 25_000 }),
        ],
        destination: { hasAccount: true, ready: false },
      }),
      settings,
    );
    expect(result).toMatchObject({ ready: false });
    if (result.ready) throw new Error("expected waiting");
    expect(result.reasons.map((reason) => reason.message)).toEqual([
      "Dispute open on lot 17",
      "Lot 3 is held: seller agreement not signed",
      "Nothing to pay: the seller owes £300.00",
      "The seller's Stripe set-up isn't finished, so they can't receive a transfer yet.",
      "A buyer refund on lot 9 is still processing",
      "Adjustment of £250.00 needs a second person to approve",
    ]);
  });

  it("keeps the order of the checks whatever the order of the lines", () => {
    const result = payoutReadiness(
      facts({
        lines: [line({ id: "a", refundInFlight: true }), line({ id: "b", disputeOpen: true })],
      }),
      settings,
    );
    if (result.ready) throw new Error("expected waiting");
    expect(result.reasons.map((reason) => reason.code)).toEqual([
      "dispute_open",
      "refund_in_flight",
    ]);
  });

  it("names the lot with its line id", () => {
    const result = payoutReadiness(
      facts({ lines: [line({ id: "x9", disputeOpen: true })] }),
      settings,
    );
    if (result.ready) throw new Error("expected waiting");
    expect(result.reasons[0]).toMatchObject({ lineId: "x9" });
  });

  it("uses the shared wording when a buyer paid outside Stripe", () => {
    const result = payoutReadiness(facts({ lines: [line({ paidOutsideStripe: true })] }), settings);
    if (result.ready) throw new Error("expected waiting");
    expect(result.reasons[0]?.message).toBe(PAID_OUTSIDE_STRIPE_REASON);
  });

  describe("paying by hand", () => {
    it("does not need a Stripe destination", () => {
      const noStripe = facts({ destination: { hasAccount: false, ready: false } });
      expect(codes(noStripe, "outside_stripe")).toEqual([]);
    });

    it("is not stopped by a buyer who paid outside Stripe", () => {
      const outside = facts({ lines: [line({ paidOutsideStripe: true })] });
      expect(codes(outside, "outside_stripe")).toEqual([]);
      expect(codes(outside, "stripe")).toEqual(["paid_outside_stripe"]);
    });

    it("still waits on disputes, refunds, held sales, adjustments and approval", () => {
      const many = facts({
        netMinor: 2_000_000,
        lines: [
          line({ disputeOpen: true, termsHeldReason: "held", refundInFlight: true }),
          line({ id: "adj", kind: "adjustment", amountMinor: 100 }),
        ],
      });
      expect(codes(many, "outside_stripe")).toEqual([
        "dispute_open",
        "sale_held",
        "refund_in_flight",
        "adjustment_not_approved",
        "approval_needed",
      ]);
    });
  });

  describe("second person", () => {
    it.each([
      [999_999, false],
      [1_000_000, true],
      [1_000_001, true],
    ])("net %i needs approval: %s", (netMinor, needs) => {
      expect(codes(facts({ netMinor })).includes("approval_needed")).toBe(needs);
    });

    it("is satisfied once approved", () => {
      expect(codes(facts({ netMinor: 5_000_000, paymentApproved: true }))).toEqual([]);
    });

    it("follows the setting, not a fixed figure", () => {
      const result = payoutReadiness(facts({ netMinor: 600_000 }), {
        fourEyesThresholdMinor: 500_000,
      });
      expect(result.ready).toBe(false);
    });

    it("accepts an approved adjustment and credit, and flags an unapproved credit", () => {
      const approved = facts({
        lines: [
          line(),
          line({ id: "adj", kind: "adjustment", amountMinor: 25_000, approved: true }),
        ],
      });
      expect(codes(approved)).toEqual([]);
      const credit = facts({
        lines: [line(), line({ id: "c", kind: "platform_credit", amountMinor: 1_000 })],
      });
      const result = payoutReadiness(credit, settings);
      if (result.ready) throw new Error("expected waiting");
      expect(result.reasons[0]?.message).toBe("Credit of £10.00 needs a second person to approve");
    });

    it("never asks approval for a negative line", () => {
      expect(
        codes(facts({ lines: [line(), line({ id: "r", kind: "refund", amountMinor: -12_000 })] })),
      ).toEqual([]);
    });
  });
});
