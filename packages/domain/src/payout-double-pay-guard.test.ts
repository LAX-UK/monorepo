import { describe, expect, it } from "vitest";
import {
  TRANSFER_IN_FLIGHT_MESSAGE,
  evaluateRecordOutsideStripe,
  evaluateStripePay,
  lineHasLiveTransfer,
  linesToSend,
  undoOutsideStripe,
} from "./payout-double-pay-guard.js";
import {
  type DisbursementStatus,
  PAYOUT_LIFECYCLE_STATUSES,
  type PayoutDisbursement,
  type PayoutLifecycleStatus,
} from "./payout-state-machine.js";
import {
  TRANSFER_OUTCOME_UNKNOWN_PREFIX,
  TRANSFER_REFUSED_PREFIX,
} from "./payout-transfer-attempt.js";

const transfer = (
  lineId: string | null,
  status: DisbursementStatus,
  amountMinor = 100_00,
): PayoutDisbursement => ({
  id: `d-${lineId}-${status}`,
  method: "stripe",
  lineId,
  status,
  amountMinor,
});
const byHand = (amountMinor = 100_00): PayoutDisbursement => ({
  id: "hand",
  method: "outside_stripe",
  lineId: null,
  status: "created",
  amountMinor,
});

describe("lineHasLiveTransfer and linesToSend", () => {
  it.each<[DisbursementStatus, boolean]>([
    ["pending", true],
    ["created", true],
    ["outcome_unknown", true],
    ["failed", false],
  ])("a %s transfer makes the line live: %s", (status, live) => {
    expect(lineHasLiveTransfer("a", [transfer("a", status)])).toBe(live);
  });

  it("ignores other lines and payments by hand", () => {
    expect(lineHasLiveTransfer("a", [transfer("b", "created"), byHand()])).toBe(false);
  });

  it("sends only lines with no live transfer, so a retry never repeats a transfer", () => {
    const disbursements = [
      transfer("a", "created"),
      transfer("b", "failed"),
      transfer("c", "pending"),
    ];
    expect(linesToSend(["a", "b", "c", "d"], disbursements)).toEqual(["b", "d"]);
  });

  it("a created transfer is never offered again however many times it is asked", () => {
    const disbursements = [transfer("a", "created")];
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(linesToSend(["a"], disbursements)).toEqual([]);
    }
  });
});

describe("an approval to pay outside Stripe", () => {
  const base = {
    failureReason: null,
    disbursements: [] as PayoutDisbursement[],
    unsentLineIds: ["a"],
    outsideStripeApproved: true,
  };

  it("refuses Stripe pay while it is in force, on an open or failed payout", () => {
    for (const status of ["scheduled", "failed"] as const) {
      expect(evaluateStripePay({ ...base, status })).toEqual({
        ok: false,
        refusal: {
          code: "approved_outside_stripe",
          message:
            "Approved to pay outside Stripe. Withdraw the approval before paying with Stripe.",
        },
      });
    }
  });

  it("allows Stripe pay again once withdrawn", () => {
    expect(
      evaluateStripePay({ ...base, status: "scheduled", outsideStripeApproved: false }),
    ).toEqual({
      ok: true,
    });
  });

  it("does not stop recording the payment by hand", () => {
    expect(
      evaluateRecordOutsideStripe({
        status: "scheduled",
        failureReason: null,
        disbursements: [],
        netMinor: 42_500_00,
        unsentLinesCheckedWithStripe: false,
      }),
    ).toEqual({ ok: true, amountMinor: 42_500_00 });
  });
});

describe("a pending transfer", () => {
  it("refuses Stripe pay on an open or failed payout", () => {
    for (const status of ["scheduled", "failed"] as const) {
      expect(
        evaluateStripePay({
          status,
          failureReason: null,
          disbursements: [transfer("a", "pending")],
          unsentLineIds: ["a", "b"],
          outsideStripeApproved: false,
        }),
      ).toMatchObject({ ok: false, refusal: { code: "transfer_in_flight" } });
    }
  });
});

describe("evaluateStripePay", () => {
  const facts = (status: PayoutLifecycleStatus, disbursements: PayoutDisbursement[] = []) => ({
    status,
    failureReason: null,
    disbursements,
    unsentLineIds: ["a", "b"],
    outsideStripeApproved: false,
  });

  it("allows an open payout with nothing recorded", () => {
    expect(evaluateStripePay(facts("scheduled"))).toEqual({ ok: true });
  });

  it("allows a failed payout with unsent lines", () => {
    expect(
      evaluateStripePay(facts("failed", [transfer("a", "created"), transfer("b", "failed")])),
    ).toEqual({
      ok: true,
    });
  });

  it("refuses a failed payout whose every line already has a transfer", () => {
    const decision = evaluateStripePay(
      facts("failed", [transfer("a", "created"), transfer("b", "created")]),
    );
    expect(decision).toMatchObject({ ok: false, refusal: { code: "nothing_unsent" } });
  });

  it.each(["sending", "in_transit", "transfer_blocked"] as const)(
    "refuses %s as in flight",
    (status) => {
      expect(evaluateStripePay(facts(status))).toEqual({
        ok: false,
        refusal: { code: "transfer_in_flight", message: TRANSFER_IN_FLIGHT_MESSAGE },
      });
    },
  );

  it.each(["paid", "reversed", "void", "clawback_pending"] as const)("refuses %s", (status) => {
    expect(evaluateStripePay(facts(status))).toMatchObject({
      ok: false,
      refusal: { code: "not_payable_status" },
    });
  });

  it("refuses any payout once a payment by hand is recorded, whatever its status", () => {
    for (const status of PAYOUT_LIFECYCLE_STATUSES) {
      expect(evaluateStripePay(facts(status, [byHand()]))).toMatchObject({
        ok: false,
        refusal: { code: "already_paid_outside_stripe" },
      });
    }
  });

  it("refuses while any transfer's outcome is unknown, even on an open or failed payout", () => {
    for (const status of ["scheduled", "failed"] as const) {
      expect(evaluateStripePay(facts(status, [transfer("a", "outcome_unknown")]))).toMatchObject({
        ok: false,
        refusal: { code: "outcome_unknown", message: TRANSFER_IN_FLIGHT_MESSAGE },
      });
    }
  });
});

describe("evaluateRecordOutsideStripe", () => {
  const facts = (
    status: PayoutLifecycleStatus,
    disbursements: PayoutDisbursement[] = [],
    overrides: { netMinor?: number; unsentLinesCheckedWithStripe?: boolean } = {},
  ) => ({
    status,
    failureReason: null,
    disbursements,
    netMinor: 8_467_00,
    unsentLinesCheckedWithStripe: false,
    ...overrides,
  });

  it("records the whole net on an open payout", () => {
    expect(evaluateRecordOutsideStripe(facts("scheduled"))).toEqual({
      ok: true,
      amountMinor: 8_467_00,
    });
  });

  it("on a failed payout, needs every unsent line checked with Stripe", () => {
    const sent = [transfer("a", "created", 7_524_00), transfer("b", "failed", 943_00)];
    expect(evaluateRecordOutsideStripe(facts("failed", sent))).toMatchObject({
      ok: false,
      refusal: { code: "unsent_lines_unchecked" },
    });
    expect(
      evaluateRecordOutsideStripe(facts("failed", sent, { unsentLinesCheckedWithStripe: true })),
    ).toEqual({ ok: true, amountMinor: 943_00 });
  });

  it("records only what Stripe has not sent, never the whole net again", () => {
    const decision = evaluateRecordOutsideStripe(
      facts("failed", [transfer("a", "created", 5_000_00)], { unsentLinesCheckedWithStripe: true }),
    );
    expect(decision).toEqual({ ok: true, amountMinor: 3_467_00 });
  });

  it("refuses when Stripe already sent everything", () => {
    expect(
      evaluateRecordOutsideStripe(
        facts("failed", [transfer("a", "created", 8_467_00)], {
          unsentLinesCheckedWithStripe: true,
        }),
      ),
    ).toMatchObject({ ok: false, refusal: { code: "nothing_unsent" } });
  });

  it("does not count a refused or unknown transfer as sent", () => {
    expect(
      evaluateRecordOutsideStripe(facts("scheduled", [transfer("a", "failed", 5_000_00)])),
    ).toEqual({ ok: true, amountMinor: 8_467_00 });
  });

  it.each(["sending", "in_transit", "transfer_blocked"] as const)("refuses %s", (status) => {
    expect(evaluateRecordOutsideStripe(facts(status))).toMatchObject({
      ok: false,
      refusal: { code: "transfer_in_flight", message: TRANSFER_IN_FLIGHT_MESSAGE },
    });
  });

  it.each(["paid", "reversed", "void", "clawback_pending"] as const)("refuses %s", (status) => {
    expect(evaluateRecordOutsideStripe(facts(status))).toMatchObject({
      ok: false,
      refusal: { code: "not_payable_status" },
    });
  });

  it("refuses a second payment by hand: only one person can record it", () => {
    expect(evaluateRecordOutsideStripe(facts("scheduled", [byHand()]))).toMatchObject({
      ok: false,
      refusal: { code: "already_paid_outside_stripe" },
    });
  });

  it("refuses while an outcome is unknown", () => {
    expect(
      evaluateRecordOutsideStripe(
        facts("failed", [transfer("a", "outcome_unknown")], { unsentLinesCheckedWithStripe: true }),
      ),
    ).toMatchObject({ ok: false, refusal: { code: "outcome_unknown" } });
  });

  it("never lets both ways pay one payout: after either, the other is refused", () => {
    // A pending Stripe transfer refuses a payment by hand even on a payout still marked open.
    for (const status of ["scheduled", "failed", "sending"] as const) {
      expect(
        evaluateRecordOutsideStripe(
          facts(status, [transfer("a", "pending")], { unsentLinesCheckedWithStripe: true }),
        ).ok,
      ).toBe(false);
    }
    expect(
      evaluateStripePay({
        status: "scheduled",
        failureReason: null,
        disbursements: [byHand()],
        unsentLineIds: ["a"],
        outsideStripeApproved: false,
      }).ok,
    ).toBe(false);
  });

  it("refuses on the payout's own unknown-outcome marker, with no disbursement row", () => {
    const failureReason = `${TRANSFER_OUTCOME_UNKNOWN_PREFIX} api_error - boom`;
    expect(evaluateRecordOutsideStripe({ ...facts("scheduled"), failureReason })).toMatchObject({
      ok: false,
      refusal: { code: "outcome_unknown" },
    });
    expect(
      evaluateStripePay({
        ...facts("scheduled"),
        failureReason,
        unsentLineIds: ["a"],
        outsideStripeApproved: false,
      }),
    ).toMatchObject({ ok: false, refusal: { code: "outcome_unknown" } });
  });

  it("is not stopped by a refused transfer's own marker", () => {
    const failureReason = `${TRANSFER_REFUSED_PREFIX} card_declined - no`;
    expect(evaluateRecordOutsideStripe({ ...facts("scheduled"), failureReason }).ok).toBe(true);
  });
});

describe("undoOutsideStripe", () => {
  const lines = ["a", "b", "c"];

  it("on a payout paid wholly by hand with no other open payout, reopens it", () => {
    expect(
      undoOutsideStripe({ disbursements: [byHand()], lineIds: lines, sellerHasOpenPayout: false }),
    ).toEqual({
      ok: true,
      removedDisbursementIds: ["hand"],
      statusAfter: "scheduled",
      linesToMove: [],
    });
  });

  it("with another open payout, closes this one and moves every line", () => {
    expect(
      undoOutsideStripe({ disbursements: [byHand()], lineIds: lines, sellerHasOpenPayout: true }),
    ).toEqual({
      ok: true,
      removedDisbursementIds: ["hand"],
      statusAfter: "void",
      linesToMove: ["a", "b", "c"],
    });
  });

  it("on a part-sent payout, returns it to failed and moves no line", () => {
    for (const sellerHasOpenPayout of [true, false]) {
      expect(
        undoOutsideStripe({
          disbursements: [transfer("a", "created"), transfer("b", "created"), byHand(943_00)],
          lineIds: lines,
          sellerHasOpenPayout,
        }),
      ).toEqual({
        ok: true,
        removedDisbursementIds: ["hand"],
        statusAfter: "failed",
        linesToMove: [],
      });
    }
  });

  it("returns a payout whose every transfer was refused to failed, never reopening it", () => {
    for (const sellerHasOpenPayout of [true, false]) {
      expect(
        undoOutsideStripe({
          disbursements: [transfer("a", "failed"), transfer("b", "failed"), byHand()],
          lineIds: lines,
          sellerHasOpenPayout,
        }),
      ).toEqual({
        ok: true,
        removedDisbursementIds: ["hand"],
        statusAfter: "failed",
        linesToMove: [],
      });
    }
  });

  it("removes only the payment by hand, never a Stripe transfer", () => {
    const result = undoOutsideStripe({
      disbursements: [transfer("a", "created"), byHand()],
      lineIds: lines,
      sellerHasOpenPayout: true,
    });
    if (!result.ok) throw new Error("expected ok");
    expect(result.removedDisbursementIds).toEqual(["hand"]);
  });

  it("never moves a line that has a live transfer", () => {
    // A refused transfer is not live; a created, pending or unknown one is.
    const result = undoOutsideStripe({
      disbursements: [byHand(), transfer("b", "failed")],
      lineIds: lines,
      sellerHasOpenPayout: true,
    });
    if (!result.ok) throw new Error("expected ok");
    for (const lineId of result.linesToMove) {
      expect(lineHasLiveTransfer(lineId, [byHand(), transfer("b", "failed")])).toBe(false);
    }
  });

  it("refuses when no payment by hand is recorded", () => {
    expect(
      undoOutsideStripe({
        disbursements: [transfer("a", "created")],
        lineIds: lines,
        sellerHasOpenPayout: false,
      }),
    ).toMatchObject({ ok: false });
  });
});
