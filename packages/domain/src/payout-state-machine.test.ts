import { describe, expect, it } from "vitest";
import {
  PAYOUT_LIFECYCLE_STATUSES,
  PAYOUT_TRANSITIONS,
  type PayoutDisbursement,
  type PayoutLifecycleStatus,
  canPayoutTransition,
  isFrozen,
  payoutAcceptsLines,
  payoutTransitionRefusal,
  statusFromDisbursements,
} from "./payout-state-machine.js";
import {
  TRANSFER_OUTCOME_UNKNOWN_PREFIX,
  TRANSFER_REFUSED_PREFIX,
} from "./payout-transfer-attempt.js";

const ALLOWED: ReadonlyArray<[PayoutLifecycleStatus, PayoutLifecycleStatus]> = [
  ["scheduled", "sending"],
  ["scheduled", "in_transit"],
  ["scheduled", "paid"],
  ["scheduled", "failed"],
  ["scheduled", "transfer_blocked"],
  ["scheduled", "clawback_pending"],
  ["scheduled", "void"],
  ["sending", "in_transit"],
  ["sending", "failed"],
  ["sending", "transfer_blocked"],
  ["sending", "void"],
  ["sending", "scheduled"],
  ["in_transit", "paid"],
  ["in_transit", "failed"],
  ["in_transit", "reversed"],
  ["paid", "reversed"],
  ["paid", "scheduled"],
  ["paid", "failed"],
  ["paid", "void"],
  ["failed", "sending"],
  ["failed", "in_transit"],
  ["failed", "paid"],
  ["failed", "transfer_blocked"],
  ["failed", "clawback_pending"],
  ["transfer_blocked", "in_transit"],
  ["transfer_blocked", "failed"],
  ["clawback_pending", "paid"],
];

describe("payout transitions", () => {
  it("lists every status", () => {
    expect(Object.keys(PAYOUT_TRANSITIONS).sort()).toEqual([...PAYOUT_LIFECYCLE_STATUSES].sort());
  });

  it.each(ALLOWED)("allows %s -> %s", (from, to) => {
    expect(canPayoutTransition(from, to)).toBe(true);
    expect(payoutTransitionRefusal(from, to)).toBeNull();
  });

  const forbidden = PAYOUT_LIFECYCLE_STATUSES.flatMap((from) =>
    PAYOUT_LIFECYCLE_STATUSES.filter((to) => !ALLOWED.some(([a, b]) => a === from && b === to)).map(
      (to) => [from, to] as const,
    ),
  );

  it("has every forbidden pair covered (the full status square)", () => {
    expect(forbidden.length + ALLOWED.length).toBe(PAYOUT_LIFECYCLE_STATUSES.length ** 2);
  });

  it.each(forbidden)("forbids %s -> %s", (from, to) => {
    expect(canPayoutTransition(from, to)).toBe(false);
    expect(payoutTransitionRefusal(from, to)).not.toBeNull();
  });

  it("never lets a status follow itself", () => {
    for (const status of PAYOUT_LIFECYCLE_STATUSES) {
      expect(canPayoutTransition(status, status)).toBe(false);
    }
  });

  it("never lets a sending payout jump to paid", () => {
    expect(canPayoutTransition("sending", "paid")).toBe(false);
  });

  it("never moves a payout back into sending from a final status", () => {
    expect(canPayoutTransition("void", "sending")).toBe(false);
    expect(canPayoutTransition("reversed", "sending")).toBe(false);
  });

  it("makes reversed and void final, with their own wording", () => {
    for (const to of PAYOUT_LIFECYCLE_STATUSES) {
      expect(payoutTransitionRefusal("reversed", to)?.code).toBe("final_status");
      expect(payoutTransitionRefusal("void", to)?.code).toBe("final_status");
    }
    expect(payoutTransitionRefusal("void", "paid")?.message).toBe("A closed payout cannot change.");
    expect(payoutTransitionRefusal("reversed", "paid")?.message).toBe(
      "A reversed payout cannot change.",
    );
  });

  it("names a refused move in plain words", () => {
    expect(payoutTransitionRefusal("sending", "paid")).toEqual({
      code: "not_allowed",
      message: "A payout that is sending cannot become paid.",
    });
  });

  it("only the open status can be sent through Stripe", () => {
    const toSending = PAYOUT_LIFECYCLE_STATUSES.filter((from) =>
      canPayoutTransition(from, "sending"),
    );
    expect(toSending).toEqual(["scheduled", "failed"]);
  });
});

describe("freezing", () => {
  const open = { status: "scheduled", failureReason: null, outsideStripeApproved: false } as const;

  it("an open payout with no approval takes lines and is not frozen", () => {
    expect(payoutAcceptsLines(open)).toBe(true);
    expect(isFrozen(open)).toBe(false);
  });

  it("an approval to pay outside Stripe freezes it", () => {
    expect(payoutAcceptsLines({ ...open, outsideStripeApproved: true })).toBe(false);
    expect(isFrozen({ ...open, outsideStripeApproved: true })).toBe(true);
  });

  it.each(PAYOUT_LIFECYCLE_STATUSES.filter((status) => status !== "scheduled"))(
    "%s takes no lines and is frozen",
    (status) => {
      expect(payoutAcceptsLines({ ...open, status })).toBe(false);
      expect(isFrozen({ ...open, status })).toBe(true);
    },
  );

  it("an unknown transfer outcome freezes the payout but a refused one does not", () => {
    const unknown = { ...open, failureReason: `${TRANSFER_OUTCOME_UNKNOWN_PREFIX} x - y` };
    expect(payoutAcceptsLines(unknown)).toBe(false);
    expect(isFrozen(unknown)).toBe(true);
    expect(isFrozen({ ...open, failureReason: `${TRANSFER_REFUSED_PREFIX} x - y` })).toBe(false);
    expect(payoutAcceptsLines({ ...open, failureReason: `${TRANSFER_REFUSED_PREFIX} x - y` })).toBe(
      true,
    );
  });
});

describe("statusFromDisbursements", () => {
  const stripe = (status: PayoutDisbursement["status"], id = status): PayoutDisbursement => ({
    id,
    method: "stripe",
    lineId: id,
    status,
    amountMinor: 100,
  });

  it.each<[string, PayoutDisbursement[], string]>([
    ["nothing yet", [], "sending"],
    ["all created", [stripe("created", "a"), stripe("created", "b")], "in_transit"],
    ["one pending", [stripe("created", "a"), stripe("pending", "b")], "sending"],
    ["one unknown", [stripe("created", "a"), stripe("outcome_unknown", "b")], "sending"],
    [
      "a refusal with one still pending",
      [stripe("failed", "a"), stripe("pending", "b")],
      "sending",
    ],
    [
      "a refusal with one unknown",
      [stripe("failed", "a"), stripe("outcome_unknown", "b")],
      "sending",
    ],
    ["a refusal and the rest created", [stripe("failed", "a"), stripe("created", "b")], "failed"],
    ["every one refused", [stripe("failed", "a"), stripe("failed", "b")], "failed"],
  ])("%s -> %s", (_name, disbursements, expected) => {
    expect(statusFromDisbursements(disbursements)).toBe(expected);
  });

  describe("nothing left to send", () => {
    it("closes a payout with no transfer void when the seller has an open payout", () => {
      expect(
        statusFromDisbursements([], { nothingLeftToSend: true, sellerHasOpenPayout: true }),
      ).toBe("void");
    });

    it("reopens it when the seller has none", () => {
      expect(
        statusFromDisbursements([], { nothingLeftToSend: true, sellerHasOpenPayout: false }),
      ).toBe("scheduled");
      expect(statusFromDisbursements([], { nothingLeftToSend: true })).toBe("scheduled");
    });

    it("stays sending while something can still be sent", () => {
      expect(statusFromDisbursements([], { sellerHasOpenPayout: true })).toBe("sending");
    });

    it("never closes or reopens a payout that has any Stripe transfer", () => {
      for (const status of ["pending", "created", "failed", "outcome_unknown"] as const) {
        const result = statusFromDisbursements([stripe(status)], {
          nothingLeftToSend: true,
          sellerHasOpenPayout: true,
        });
        expect(["void", "scheduled"]).not.toContain(result);
      }
    });

    it("ends sending with a status a sending payout may take", () => {
      for (const sellerHasOpenPayout of [true, false]) {
        const result = statusFromDisbursements([], {
          nothingLeftToSend: true,
          sellerHasOpenPayout,
        });
        expect(canPayoutTransition("sending", result)).toBe(true);
      }
    });
  });

  it("ignores payments by hand", () => {
    const byHand: PayoutDisbursement = {
      id: "h",
      method: "outside_stripe",
      lineId: null,
      status: "created",
      amountMinor: 100,
    };
    expect(statusFromDisbursements([byHand])).toBe("sending");
    expect(statusFromDisbursements([byHand, stripe("created")])).toBe("in_transit");
  });

  it("only ever answers with a status a sending payout may take", () => {
    const statuses: PayoutDisbursement["status"][] = [
      "pending",
      "created",
      "failed",
      "outcome_unknown",
    ];
    for (const a of statuses) {
      for (const b of statuses) {
        const result = statusFromDisbursements([stripe(a, "a"), stripe(b, "b")]);
        expect(canPayoutTransition("sending", result) || result === "sending").toBe(true);
      }
    }
  });
});
