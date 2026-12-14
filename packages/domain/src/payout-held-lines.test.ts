import { describe, expect, it } from "vitest";
import { netMatchesGrossLessFees } from "./payout-allocation.js";
import { minorOfAmount } from "./payout-amounts.js";
import {
  automaticHoldReason,
  evaluateMoveBack,
  evaluateMoveToNextPayout,
  heldLineReturn,
  holdAtSend,
  isLineLocationValid,
  lineLocation,
  payoutTotalLines,
  rejoinsWhenPayoutFreezes,
} from "./payout-held-lines.js";
import type { FreezeFacts, PayoutDisbursement } from "./payout-state-machine.js";
import { payoutTotals } from "./selling-records.js";

const open: FreezeFacts = {
  status: "scheduled",
  failureReason: null,
  outsideStripeApproved: false,
};
const held = { payoutId: null, heldFor: "seller-1" };
const onPayout = { payoutId: "p1", heldFor: null };
const created = (lineId: string): PayoutDisbursement => ({
  id: `d-${lineId}`,
  method: "stripe",
  lineId,
  status: "created",
  amountMinor: 100,
});

describe("line location", () => {
  it.each([
    [onPayout, "on_payout", true],
    [held, "held", true],
    [{ payoutId: "p1", heldFor: "seller-1" }, "invalid", false],
    [{ payoutId: null, heldFor: null }, "invalid", false],
  ])("%j is %s", (line, kind, valid) => {
    expect(lineLocation(line)).toBe(kind);
    expect(isLineLocationValid(line)).toBe(valid);
  });

  it("keeps net = gross - fees on a payout whose held lines are left out", () => {
    const sale = (amount: string, fee: string) => ({
      kind: "sale",
      amount,
      payment: { amount, platformFee: fee },
    });
    const lines = [
      { ...sale("1000.00", "150.00"), ...onPayout },
      { ...sale("400.00", "60.00"), ...onPayout },
      { ...sale("700.00", "105.00"), ...held },
    ];
    const totals = payoutTotals(payoutTotalLines(lines), "12.50");
    expect(totals).toEqual({
      gross: "1400.00",
      platformFee: "210.00",
      stripeFee: "12.50",
      net: "1177.50",
    });
    expect(
      netMatchesGrossLessFees({
        grossMinor: minorOfAmount(totals.gross),
        platformFeeMinor: minorOfAmount(totals.platformFee),
        stripeFeeMinor: minorOfAmount(totals.stripeFee),
        netMinor: minorOfAmount(totals.net),
      }),
    ).toBe(true);
  });

  it("holds no line in a payout's totals", () => {
    const lines = [
      { id: "a", ...onPayout },
      { id: "b", ...held },
      { id: "c", payoutId: "p1", heldFor: "s" },
    ];
    expect(payoutTotalLines(lines).map((line) => line.id)).toEqual(["a"]);
  });
});

describe("evaluateMoveToNextPayout", () => {
  const facts = (overrides: Partial<Parameters<typeof evaluateMoveToNextPayout>[0]> = {}) => ({
    payout: open,
    lineId: "a",
    lineOnThisPayout: true,
    disbursements: [],
    reason: "Dispute opened on lot 17",
    ...overrides,
  });

  it("lets staff move a line out of an open payout", () => {
    expect(evaluateMoveToNextPayout(facts())).toEqual({ ok: true });
  });

  it("refuses on a frozen payout, however it froze", () => {
    for (const payout of [
      { ...open, status: "sending" as const },
      { ...open, status: "paid" as const },
      { ...open, outsideStripeApproved: true },
    ]) {
      expect(evaluateMoveToNextPayout(facts({ payout }))).toMatchObject({
        ok: false,
        refusal: { code: "payout_frozen" },
      });
    }
  });

  it.each(["pending", "outcome_unknown"] as const)(
    "never moves a line whose latest transfer is %s: it may exist at Stripe",
    (status) => {
      const open: PayoutDisbursement = { ...created("a"), status };
      expect(evaluateMoveToNextPayout(facts({ disbursements: [open] }))).toMatchObject({
        ok: false,
        refusal: { code: "transfer_created" },
      });
    },
  );

  it("never moves a line whose transfer was created", () => {
    expect(evaluateMoveToNextPayout(facts({ disbursements: [created("a")] }))).toMatchObject({
      ok: false,
      refusal: { code: "transfer_created" },
    });
  });

  it("moves a line whose transfer was refused", () => {
    const refused: PayoutDisbursement = { ...created("a"), status: "failed" };
    expect(evaluateMoveToNextPayout(facts({ disbursements: [refused] }))).toEqual({ ok: true });
  });

  it("needs a reason, and a line that is on this payout", () => {
    for (const reason of ["", "   "]) {
      expect(evaluateMoveToNextPayout(facts({ reason }))).toMatchObject({
        ok: false,
        refusal: { code: "reason_required" },
      });
    }
    expect(evaluateMoveToNextPayout(facts({ lineOnThisPayout: false }))).toMatchObject({
      ok: false,
      refusal: { code: "not_on_payout" },
    });
  });

  it("is not blocked by another line's transfer", () => {
    expect(evaluateMoveToNextPayout(facts({ disbursements: [created("b")] }))).toEqual({
      ok: true,
    });
  });
});

describe("evaluateMoveBack", () => {
  const facts = (overrides: Partial<Parameters<typeof evaluateMoveBack>[0]> = {}) => ({
    line: held,
    reason: "Dispute settled",
    openPayout: open,
    disputeOpen: false,
    refundOpen: false,
    ...overrides,
  });

  it("moves a held line back into the open payout", () => {
    expect(evaluateMoveBack(facts())).toEqual({ ok: true });
  });

  it("is disabled while the dispute is open, with the words staff read", () => {
    expect(evaluateMoveBack(facts({ disputeOpen: true }))).toEqual({
      ok: false,
      refusal: {
        code: "dispute_open",
        message: "It returns with the next payout once the dispute is closed.",
      },
    });
  });

  it("is disabled while the buyer refund is open", () => {
    expect(evaluateMoveBack(facts({ refundOpen: true }))).toEqual({
      ok: false,
      refusal: {
        code: "refund_open",
        message: "It returns with the next payout once the refund is closed.",
      },
    });
  });

  it("needs a reason", () => {
    for (const reason of ["", "  "]) {
      expect(evaluateMoveBack(facts({ reason }))).toMatchObject({
        ok: false,
        refusal: { code: "reason_required" },
      });
    }
  });

  it("refuses a line that is not held", () => {
    expect(evaluateMoveBack(facts({ line: onPayout }))).toMatchObject({
      ok: false,
      refusal: { code: "not_held" },
    });
  });

  it("refuses when the seller has no open payout, or it is frozen", () => {
    expect(evaluateMoveBack(facts({ openPayout: null }))).toMatchObject({
      ok: false,
      refusal: { code: "no_open_payout" },
    });
    expect(
      evaluateMoveBack(facts({ openPayout: { ...open, outsideStripeApproved: true } })),
    ).toMatchObject({
      ok: false,
      refusal: { code: "payout_frozen" },
    });
    expect(evaluateMoveBack(facts({ openPayout: { ...open, status: "sending" } }))).toMatchObject({
      ok: false,
      refusal: { code: "payout_frozen" },
    });
  });
});

describe("automaticHoldReason", () => {
  it.each([
    [
      { lotLabel: "lot 17", disputeOpened: true, refundInFlight: false },
      "Dispute opened on lot 17",
    ],
    [
      { lotLabel: "lot 17", disputeOpened: false, refundInFlight: true },
      "Buyer refund in progress on lot 17",
    ],
    [{ lotLabel: null, disputeOpened: true, refundInFlight: false }, "Dispute opened on a lot"],
    [{ lotLabel: "lot 17", disputeOpened: true, refundInFlight: true }, "Dispute opened on lot 17"],
    [{ lotLabel: "lot 17", disputeOpened: false, refundInFlight: false }, null],
  ])("%j -> %s", (facts, expected) => {
    expect(automaticHoldReason(facts)).toBe(expected);
  });
});

describe("holdAtSend", () => {
  it("holds a line disputed since the press, naming it", () => {
    expect(
      holdAtSend({ lineId: "a", lotLabel: "lot 27", disputeOpened: true, refundInFlight: false }),
    ).toEqual({
      hold: true,
      reason: "Dispute opened on lot 27",
      message: "1 lot held: dispute opened on lot 27",
    });
  });

  it("sends a clean line", () => {
    expect(
      holdAtSend({ lineId: "a", lotLabel: "lot 27", disputeOpened: false, refundInFlight: false }),
    ).toEqual({ hold: false });
  });
});

describe("rejoinsWhenPayoutFreezes", () => {
  it.each([
    [held, false, false, true],
    [held, true, false, false],
    [held, false, true, false],
    [onPayout, false, false, false],
  ])("%j dispute %s refund %s -> %s", (line, disputeOpen, refundOpen, expected) => {
    expect(rejoinsWhenPayoutFreezes({ line, disputeOpen, refundOpen })).toBe(expected);
  });
});

describe("heldLineReturn", () => {
  const facts = (overrides: Partial<Parameters<typeof heldLineReturn>[0]> = {}) => ({
    line: held,
    cause: "dispute" as const,
    disputeOpen: false,
    disputeLost: false,
    refundOpen: false,
    companionLineReady: false,
    ...overrides,
  });

  it("returns by itself when its dispute closes without a loss", () => {
    expect(heldLineReturn(facts())).toEqual({ returns: true, withCompanion: false });
  });

  it("stays while the dispute or the refund is open", () => {
    expect(heldLineReturn(facts({ disputeOpen: true }))).toEqual({
      returns: false,
      reason: "dispute_open",
    });
    expect(heldLineReturn(facts({ refundOpen: true }))).toEqual({
      returns: false,
      reason: "refund_open",
    });
  });

  it("returns a lost dispute only together with its dispute line, so they net", () => {
    expect(heldLineReturn(facts({ disputeLost: true }))).toEqual({
      returns: false,
      reason: "awaiting_companion",
    });
    expect(heldLineReturn(facts({ disputeLost: true, companionLineReady: true }))).toEqual({
      returns: true,
      withCompanion: true,
    });
  });

  it("returns a refund hold only with its refund line", () => {
    expect(heldLineReturn(facts({ cause: "refund" }))).toEqual({
      returns: false,
      reason: "awaiting_companion",
    });
    expect(heldLineReturn(facts({ cause: "refund", companionLineReady: true }))).toEqual({
      returns: true,
      withCompanion: true,
    });
    expect(heldLineReturn(facts({ cause: "refund", refundOpen: true }))).toEqual({
      returns: false,
      reason: "refund_open",
    });
  });

  it("never returns a hold staff chose, whatever has closed", () => {
    expect(heldLineReturn(facts({ cause: "staff", companionLineReady: true }))).toEqual({
      returns: false,
      reason: "staff_hold",
    });
  });

  it("does nothing for a line that is not held", () => {
    expect(heldLineReturn(facts({ line: onPayout }))).toEqual({
      returns: false,
      reason: "still_held",
    });
  });
});
