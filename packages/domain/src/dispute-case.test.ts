import { describe, expect, it } from "vitest";
import {
  type DisputeCandidate,
  type DisputeFunds,
  type DisputeInvoice,
  decideDisputeAllocation,
  disputeFundsAfter,
  disputeLineEffect,
  disputeSellerSharePence,
  heldMoneyRefundablePence,
  isDisputeAwaitingAllocation,
  isNewerDisputeSnapshot,
  isTerminalDisputeStatus,
  planAutomaticDisputeAllocation,
  refundableAfterRefunds,
} from "./dispute-case.js";

const invoice = (paymentId: string, amountPence: number, platformFeePence = 0) =>
  ({
    paymentId,
    sellerLegalEntityId: `seller-${paymentId}`,
    amountPence,
    platformFeePence,
    status: "captured",
    stripeChargeId: null,
    transferReceivedPence: 0,
    buyerLegalEntityId: "buyer-1",
  }) satisfies DisputeInvoice & DisputeCandidate;

describe("planAutomaticDisputeAllocation", () => {
  it("puts the whole disputed amount on the only invoice; the seller carries their net share", () => {
    // A £100 invoice with a £10 fee: the house bears its fee's part of a £50 dispute.
    expect(planAutomaticDisputeAllocation(5_000, [invoice("a", 10_000, 1_000)])).toEqual([
      {
        paymentId: "a",
        sellerLegalEntityId: "seller-a",
        amountPence: 5_000,
        sellerSharePence: 4_500,
      },
    ]);
  });

  it("charges the seller the same share as a finance allocation of the same amount", () => {
    const only = invoice("a", 10_000, 2_500);
    const staff = decideDisputeAllocation({
      disputedPence: 10_000,
      candidatePaymentIds: ["a"],
      invoices: [only],
      chargeId: "ch_disputed",
      chargePayerLegalEntityId: null,
      lines: [{ paymentId: "a", amountPence: 10_000 }],
    });
    expect(staff.ok).toBe(true);
    expect(planAutomaticDisputeAllocation(10_000, [only])).toEqual(staff.ok ? staff.lines : null);
  });

  it("asks the finance team when the charge paid several invoices", () => {
    expect(
      planAutomaticDisputeAllocation(20_000, [invoice("a", 10_000), invoice("b", 10_000)]),
    ).toBeNull();
  });

  it("asks the finance team when no invoice matches the charge", () => {
    expect(planAutomaticDisputeAllocation(20_000, [])).toBeNull();
  });
});

describe("isDisputeAwaitingAllocation", () => {
  it("waits while the case needs allocating and money can still be lost", () => {
    for (const status of ["needs_response", "under_review", "warning_needs_response", "lost"]) {
      expect(isDisputeAwaitingAllocation({ allocationState: "needs_allocation", status })).toBe(
        true,
      );
    }
  });

  it("leaves the queue once allocated, or when the case ended without a loss", () => {
    expect(isDisputeAwaitingAllocation({ allocationState: "allocated", status: "lost" })).toBe(
      false,
    );
    for (const status of ["won", "warning_closed", "prevented"]) {
      expect(isDisputeAwaitingAllocation({ allocationState: "needs_allocation", status })).toBe(
        false,
      );
    }
  });
});

describe("isTerminalDisputeStatus", () => {
  it("knows the statuses that end a dispute", () => {
    expect(["won", "lost", "warning_closed", "prevented"].every(isTerminalDisputeStatus)).toBe(
      true,
    );
    expect(
      ["needs_response", "under_review", "warning_under_review"].some(isTerminalDisputeStatus),
    ).toBe(false);
  });
});

describe("disputeSellerSharePence", () => {
  it("charges the seller their net share of the allocated amount", () => {
    // A £100 invoice with a £20 fee: the seller earns 80%, so carries 80% of £50.
    expect(disputeSellerSharePence(5_000, invoice("a", 10_000, 2_000))).toBe(4_000);
  });

  it("rounds in the seller's favour, so the house keeps the rounding", () => {
    expect(disputeSellerSharePence(1, invoice("a", 3, 1))).toBe(0);
    expect(disputeSellerSharePence(100, invoice("a", 300, 100))).toBe(66);
  });

  it("charges nothing on an empty invoice or one the fee swallows", () => {
    expect(disputeSellerSharePence(100, invoice("a", 0))).toBe(0);
    expect(disputeSellerSharePence(100, invoice("a", 100, 150))).toBe(0);
  });
});

describe("disputeFundsAfter", () => {
  const none: DisputeFunds = { withdrawn: false, reinstated: false };

  it("records funds withdrawn and reinstated", () => {
    expect(disputeFundsAfter("funds_withdrawn", "needs_response", none)).toEqual({
      withdrawn: true,
      reinstated: false,
    });
    expect(
      disputeFundsAfter("funds_reinstated", "won", { withdrawn: true, reinstated: false }),
    ).toEqual({
      withdrawn: true,
      reinstated: true,
    });
  });

  it("treats a won dispute's funds as returned", () => {
    expect(
      disputeFundsAfter("closed", "won", { withdrawn: true, reinstated: false }).reinstated,
    ).toBe(true);
  });

  it("leaves the funds alone on a loss or an update", () => {
    const withdrawn = { withdrawn: true, reinstated: false };
    expect(disputeFundsAfter("closed", "lost", withdrawn)).toEqual(withdrawn);
    expect(disputeFundsAfter("updated", "under_review", withdrawn)).toEqual(withdrawn);
    expect(disputeFundsAfter("created", "needs_response", none)).toEqual(none);
  });
});

describe("disputeLineEffect", () => {
  it("claws back once while the funds are withdrawn", () => {
    expect(disputeLineEffect({ withdrawn: true, reinstated: false }, "none")).toBe("withdraw");
    expect(disputeLineEffect({ withdrawn: true, reinstated: false }, "withdrawn")).toBeNull();
  });

  it("reverses once when the funds come back", () => {
    expect(disputeLineEffect({ withdrawn: true, reinstated: true }, "withdrawn")).toBe("reverse");
    expect(disputeLineEffect({ withdrawn: true, reinstated: true }, "reversed")).toBeNull();
  });

  it("never charges a seller when the funds came back first", () => {
    expect(disputeLineEffect({ withdrawn: true, reinstated: true }, "none")).toBeNull();
    expect(disputeLineEffect({ withdrawn: false, reinstated: true }, "none")).toBeNull();
  });

  it("does nothing while the funds have not moved", () => {
    expect(disputeLineEffect({ withdrawn: false, reinstated: false }, "none")).toBeNull();
  });
});

describe("isNewerDisputeSnapshot", () => {
  it("applies newer and same-second copies, never older ones", () => {
    const at = new Date("2026-11-01T10:00:00Z");
    expect(isNewerDisputeSnapshot(at, new Date("2026-11-01T10:00:01Z"))).toBe(true);
    expect(isNewerDisputeSnapshot(at, at)).toBe(true);
    expect(isNewerDisputeSnapshot(at, new Date("2026-11-01T09:59:59Z"))).toBe(false);
  });
});

describe("decideDisputeAllocation", () => {
  const invoices = [invoice("a", 10_000, 2_000), invoice("b", 20_000, 0)];
  const decide = (
    lines: { paymentId: string; amountPence: number }[],
    over: Partial<Parameters<typeof decideDisputeAllocation>[0]> = {},
  ) =>
    decideDisputeAllocation({
      disputedPence: 15_000,
      candidatePaymentIds: ["a", "b"],
      invoices,
      chargeId: "ch_disputed",
      chargePayerLegalEntityId: "buyer-1",
      lines,
      ...over,
    });

  it("accepts lines that add up to the disputed amount, each with the seller's share", () => {
    expect(
      decide([
        { paymentId: "a", amountPence: 5_000 },
        { paymentId: "b", amountPence: 10_000 },
      ]),
    ).toEqual({
      ok: true,
      lines: [
        {
          paymentId: "a",
          sellerLegalEntityId: "seller-a",
          amountPence: 5_000,
          sellerSharePence: 4_000,
        },
        {
          paymentId: "b",
          sellerLegalEntityId: "seller-b",
          amountPence: 10_000,
          sellerSharePence: 10_000,
        },
      ],
    });
  });

  it("refuses an empty allocation", () => {
    expect(decide([])).toEqual({ ok: false, reason: "no_lines" });
  });

  it("refuses the same invoice twice", () => {
    expect(
      decide([
        { paymentId: "a", amountPence: 7_500 },
        { paymentId: "a", amountPence: 7_500 },
      ]),
    ).toEqual({ ok: false, reason: "duplicate_payment" });
  });

  it("refuses an invoice that does not exist", () => {
    expect(decide([{ paymentId: "zz", amountPence: 15_000 }])).toEqual({
      ok: false,
      reason: "unknown_payment",
    });
  });

  it("refuses an invoice the charge did not pay", () => {
    expect(
      decide([{ paymentId: "b", amountPence: 15_000 }], { candidatePaymentIds: ["a"] }),
    ).toEqual({ ok: false, reason: "not_a_candidate" });
  });

  it("refuses an invoice that was never paid when the charge matched none", () => {
    for (const status of ["pending", "authorized", "cancelled"]) {
      expect(
        decide([{ paymentId: "b", amountPence: 15_000 }], {
          candidatePaymentIds: [],
          invoices: [{ ...invoice("b", 20_000), status }],
        }),
      ).toEqual({ ok: false, reason: "invoice_not_paid" });
    }
  });

  it("does not look at the status of an invoice the charge itself matched", () => {
    const decision = decide([{ paymentId: "b", amountPence: 15_000 }], {
      candidatePaymentIds: ["b"],
      invoices: [{ ...invoice("b", 20_000), status: "authorized" }],
      chargePayerLegalEntityId: null,
    });
    expect(decision.ok).toBe(true);
  });

  it("accepts money held in review when a charge or a received transfer is behind it", () => {
    const held = (extra: object) => [
      { ...invoice("b", 20_000), status: "requires_manual_review", ...extra },
    ];
    for (const extra of [{ stripeChargeId: "ch_disputed" }, { transferReceivedPence: 5_000 }]) {
      expect(
        decide([{ paymentId: "b", amountPence: 15_000 }], {
          candidatePaymentIds: [],
          invoices: held(extra),
        }).ok,
      ).toBe(true);
    }
  });

  it("does not treat a review invoice that only had a checkout opened as money taken", () => {
    // A checkout writes the PaymentIntent before the buyer pays: no charge, nothing received.
    for (const extra of [{}, { stripeChargeId: "" }]) {
      expect(
        decide([{ paymentId: "b", amountPence: 15_000 }], {
          candidatePaymentIds: [],
          invoices: [{ ...invoice("b", 20_000), status: "requires_manual_review", ...extra }],
        }),
      ).toEqual({ ok: false, reason: "invoice_not_paid" });
    }
  });

  it("computes what a refund may still return, never below zero", () => {
    expect(refundableAfterRefunds(10_000, 4_000)).toBe(6_000);
    expect(refundableAfterRefunds(10_000, 12_000)).toBe(0);
  });

  it("refuses, for a charge that matched none, an invoice recorded against another charge", () => {
    expect(
      decide([{ paymentId: "b", amountPence: 15_000 }], {
        candidatePaymentIds: [],
        invoices: [{ ...invoice("b", 20_000), stripeChargeId: "ch_other" }],
      }),
    ).toEqual({ ok: false, reason: "not_a_candidate" });
  });

  it("refuses, for a charge that matched none, an invoice billed to another payer than the charge", () => {
    expect(
      decide([{ paymentId: "b", amountPence: 15_000 }], {
        candidatePaymentIds: [],
        invoices: [{ ...invoice("b", 20_000), buyerLegalEntityId: "buyer-2" }],
      }),
    ).toEqual({ ok: false, reason: "different_payers" });
  });

  it("refuses when the payer of the charge or of the invoice is unknown", () => {
    expect(
      decide([{ paymentId: "b", amountPence: 15_000 }], {
        candidatePaymentIds: [],
        chargePayerLegalEntityId: null,
      }),
    ).toEqual({ ok: false, reason: "payer_unconfirmed" });
    expect(
      decide([{ paymentId: "b", amountPence: 15_000 }], {
        candidatePaymentIds: [],
        invoices: [{ ...invoice("b", 20_000), buyerLegalEntityId: null }],
      }),
    ).toEqual({ ok: false, reason: "payer_unconfirmed" });
  });

  it("accepts a paid invoice of the charge's payer when the charge matched none", () => {
    expect(decide([{ paymentId: "b", amountPence: 15_000 }], { candidatePaymentIds: [] }).ok).toBe(
      true,
    );
  });

  it("refuses zero, negative and fractional amounts", () => {
    for (const amountPence of [0, -5, 1.5]) {
      expect(decide([{ paymentId: "b", amountPence }])).toEqual({
        ok: false,
        reason: "amount_not_positive",
      });
    }
  });

  it("refuses more than the invoice total", () => {
    expect(decide([{ paymentId: "a", amountPence: 15_000 }])).toEqual({
      ok: false,
      reason: "exceeds_invoice",
    });
  });

  it("refuses lines that do not add up to the disputed amount", () => {
    expect(
      decide([
        { paymentId: "a", amountPence: 5_000 },
        { paymentId: "b", amountPence: 9_999 },
      ]),
    ).toEqual({ ok: false, reason: "total_mismatch" });
  });
});

describe("heldMoneyRefundablePence", () => {
  it("returns what is left of the payment when a charge holds the money", () => {
    expect(
      heldMoneyRefundablePence({ stripeChargeId: "ch_1", transferReceivedPence: 0 }, 10_000),
    ).toBe(10_000);
  });

  it("caps a refund with no charge at what the bank transfer delivered", () => {
    for (const stripeChargeId of [null, ""]) {
      expect(
        heldMoneyRefundablePence({ stripeChargeId, transferReceivedPence: 5_000 }, 10_000),
      ).toBe(5_000);
    }
  });

  it("never exceeds what is left of the payment, and never goes below zero", () => {
    expect(
      heldMoneyRefundablePence({ stripeChargeId: null, transferReceivedPence: 5_000 }, 2_000),
    ).toBe(2_000);
    expect(
      heldMoneyRefundablePence({ stripeChargeId: null, transferReceivedPence: 0 }, 2_000),
    ).toBe(0);
  });
});
