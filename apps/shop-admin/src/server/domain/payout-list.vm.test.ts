import { describe, expect, it } from "vitest";
import {
  canReviewRefund,
  firstHoldReason,
  holdsText,
  markPaidAvailability,
  markPaidConfirmLabel,
  markPaidTitle,
  panelFigures,
  payoutReference,
  payoutSourceLabel,
  presentPayoutStatus,
} from "./payout-list.vm";

describe("presentPayoutStatus", () => {
  it("never shows a raw status value", () => {
    expect(presentPayoutStatus("pending_refund_period").label).toBe("Waiting for refund period");
    expect(presentPayoutStatus("due")).toEqual({ label: "Due", tone: "warning" });
    expect(presentPayoutStatus("paid").tone).toBe("success");
  });

  it("humanises a status the API adds later", () => {
    expect(presentPayoutStatus("on_hold").label).toBe("On hold");
  });
});

describe("markPaidAvailability", () => {
  it("offers a due payout to a role that can pay", () => {
    expect(markPaidAvailability({ status: "due" }, { canMarkPaid: true })).toEqual({
      kind: "available",
    });
  });

  it("explains why a payout still in its refund period cannot be paid yet", () => {
    expect(
      markPaidAvailability({ status: "pending_refund_period" }, { canMarkPaid: true }),
    ).toEqual({ kind: "blocked", reason: "Payable once the refund period ends" });
  });

  it.each(["paid", "cancelled"])("offers nothing on a %s payout", (status) => {
    expect(markPaidAvailability({ status }, { canMarkPaid: true })).toEqual({ kind: "hidden" });
  });

  it.each(["due", "pending_refund_period", "paid", "cancelled"])(
    "hides the action on a %s payout from a role that cannot pay",
    (status) => {
      expect(markPaidAvailability({ status }, { canMarkPaid: false })).toEqual({ kind: "hidden" });
    },
  );
});

describe("the confirmation", () => {
  it("repeats the amount on the button and names the payee in the title", () => {
    expect(markPaidConfirmLabel({ netPence: 8500 })).toBe("Mark £85.00 paid");
    expect(markPaidConfirmLabel({ netPence: 123456 })).toBe("Mark £1,234.56 paid");
    expect(markPaidTitle({ ownerDisplayName: "Theo Marsh" })).toBe(
      "Mark the payout to Theo Marsh as paid?",
    );
  });

  it("quotes the payout by the first eight characters of its id", () => {
    expect(payoutReference("0f8b2c4e-1111-4222-8333-444455556666")).toBe("0f8b2c4e");
  });
});

describe("list helpers", () => {
  it("names the source of a payout", () => {
    expect(payoutSourceLabel("third_party_sale")).toBe("Third-party sale");
    expect(payoutSourceLabel("something_new")).toBe("Something new");
  });
});

describe("the On hold column", () => {
  it("lists every reason, comma separated, and nothing for a payout nothing holds", () => {
    expect(holdsText({ holds: ["Refund review", "Dispute"] })).toBe("Refund review, Dispute");
    expect(holdsText({ holds: [] })).toBeNull();
    expect(holdsText({})).toBeNull();
  });
});

describe("Mark paid on a held payout", () => {
  it("is disabled with the first hold in a sentence, even on a due payout", () => {
    expect(
      markPaidAvailability({ status: "due", holds: ["Refund review"] }, { canMarkPaid: true }),
    ).toEqual({ kind: "blocked", reason: "On hold until the refund is reviewed" });
    expect(
      markPaidAvailability(
        { status: "pending_refund_period", holds: ["Waiting for delivery"] },
        { canMarkPaid: true },
      ),
    ).toEqual({ kind: "blocked", reason: "On hold until delivery is recorded" });
  });

  it("names the first of several holds", () => {
    expect(firstHoldReason({ holds: ["Refund failed", "Dispute"] })).toBe(
      "On hold until the failed refund is retried or replaced",
    );
  });

  it("still hides the action from a role that cannot pay", () => {
    expect(
      markPaidAvailability({ status: "due", holds: ["Refund review"] }, { canMarkPaid: false }),
    ).toEqual({ kind: "hidden" });
  });
});

describe("Review refund…", () => {
  it("is offered to a role that may review, on a payout with a refund waiting", () => {
    expect(
      canReviewRefund({ refundsToReview: 1, holds: ["Refund review"] }, { canMarkPaid: true }),
    ).toBe(true);
    expect(canReviewRefund({ refundsToReview: 0, holds: [] }, { canMarkPaid: true })).toBe(false);
  });

  it("is hidden from a role that may not", () => {
    expect(
      canReviewRefund({ refundsToReview: 2, holds: ["Refund review"] }, { canMarkPaid: false }),
    ).toBe(false);
  });

  it("reads the hold when an older API sends no count", () => {
    expect(canReviewRefund({ holds: ["Refund review"] }, { canMarkPaid: true })).toBe(true);
    expect(canReviewRefund({ holds: ["Dispute"] }, { canMarkPaid: true })).toBe(false);
  });
});

describe("the panel's figures", () => {
  const payout = { grossPence: 40_000, deductionsPence: 0, refundedPence: 0, netPence: 40_000 };

  it("shows the net as it is, and no Refunded line, when nothing is refunded", () => {
    expect(panelFigures(payout, 0, false)).toEqual({
      refundedPence: 0,
      netPence: 40_000,
      provisional: false,
      showRefunded: false,
      paid: false,
      owedBackPence: 0,
    });
  });

  it("shows what the rules propose off the artist as provisional while a refund waits", () => {
    expect(panelFigures(payout, 6_000, true)).toEqual({
      refundedPence: 6_000,
      netPence: 34_000,
      provisional: true,
      showRefunded: true,
      paid: false,
      owedBackPence: 0,
    });
  });

  it("keeps the net a paid payout was paid at, and says what the review would ask back", () => {
    const paid = { ...payout, status: "paid" };
    expect(panelFigures(paid, 6_000, true)).toEqual({
      refundedPence: 6_000,
      netPence: 40_000,
      provisional: false,
      showRefunded: true,
      paid: true,
      owedBackPence: 6_000,
    });
  });

  it("asks nothing back on a paid payout when the proposed part is small", () => {
    expect(panelFigures({ ...payout, status: "paid" }, 2_500, true)).toMatchObject({
      netPence: 40_000,
      provisional: false,
      owedBackPence: 0,
    });
  });

  it("shows a paid payout as it was paid when no refund waits", () => {
    expect(panelFigures({ ...payout, status: "paid" }, 0, false)).toMatchObject({
      netPence: 40_000,
      provisional: false,
      paid: true,
      owedBackPence: 0,
    });
  });

  it("shows what was reviewed as final", () => {
    expect(
      panelFigures({ ...payout, refundedPence: 6_000, netPence: 34_000 }, 0, false),
    ).toMatchObject({
      refundedPence: 6_000,
      netPence: 34_000,
      provisional: false,
      showRefunded: true,
    });
  });
});
