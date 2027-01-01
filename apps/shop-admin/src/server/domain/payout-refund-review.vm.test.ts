import { pinClock } from "@/test/pin-clock";
import { adjustment, notStatedAdjustment, review } from "@/test/refund-review-fixtures";
import { describe, expect, it } from "vitest";
import {
  NOT_STATED_HINT,
  addsUpLine,
  carryDraft,
  confirmLabel,
  draftChanged,
  errorSummary,
  initialDraft,
  parseSavedReview,
  refundHeading,
  refundListLine,
  refundStatusLabel,
  restoreReview,
  reviewMode,
  reviewNotices,
  reviewOutcome,
  reviewRequest,
  reviewReturnSearch,
  reviewSummary,
  reviewToast,
  reviewedBy,
  saveReview,
  showsErrorSummary,
  splitFieldId,
  validateReview,
  waitingReason,
  waitsForSplit,
} from "./payout-refund-review.vm";

const ID = "a1000000-1111-4222-8333-444455556666";

pinClock();

describe("the proposed split", () => {
  it("starts from the default the rules proposed", () => {
    expect(initialDraft(review()).splits[ID]).toEqual({
      artistPence: 6_000,
      deliveryPence: 0,
      goodwillPence: 0,
    });
  });

  it("starts a refund whose purpose was never stated empty, and waits for a split", () => {
    const stated = review({ adjustments: [notStatedAdjustment] });
    const draft = initialDraft(stated);
    expect(draft.splits[notStatedAdjustment.adjustmentId]).toEqual({
      artistPence: null,
      deliveryPence: null,
      goodwillPence: null,
    });
    expect(waitsForSplit(stated, draft)).toBe(true);
    expect(NOT_STATED_HINT).toBe(
      "This refund was made outside LAX Admin, so what it was for wasn't recorded. Check the reason in Stripe, then split it.",
    );
  });

  it("names the reason it waits, and says no amount until the parts add up", () => {
    const stated = review({ adjustments: [notStatedAdjustment] });
    const draft = initialDraft(stated);
    expect(waitingReason(stated, draft)).toBe("The three parts must add up to £60.00.");
    expect(confirmLabel(stated, reviewOutcome(stated, draft))).toBe("Confirm and release");
    expect(reviewSummary(stated, draft).title).toBe(
      "Add up the three parts to see what Mira Hale will be paid",
    );
  });

  it("stops waiting once the parts add up to the refund", () => {
    const stated = review({ adjustments: [notStatedAdjustment] });
    const draft = initialDraft(stated);
    draft.splits[notStatedAdjustment.adjustmentId] = {
      artistPence: 4_000,
      deliveryPence: 0,
      goodwillPence: 2_000,
    };
    expect(waitsForSplit(stated, draft)).toBe(false);
  });
});

describe("what changing the split needs", () => {
  it("needs no reason for the proposed figures, and one for any other", () => {
    const subject = review();
    const draft = initialDraft(subject);
    expect(draftChanged(subject, draft)).toBe(false);
    draft.splits[ID] = { artistPence: 4_000, deliveryPence: 0, goodwillPence: 2_000 };
    expect(draftChanged(subject, draft)).toBe(true);
    expect(validateReview(subject, draft).note).toBe("Say why you changed the split.");
    draft.note = "  Artist agreed to share the cost ";
    expect(validateReview(subject, draft).note).toBeNull();
  });

  it("is back to needing none after the figures are put back", () => {
    const subject = review();
    const draft = initialDraft(subject);
    draft.splits[ID] = { artistPence: 5_000, deliveryPence: 0, goodwillPence: 1_000 };
    draft.splits[ID] = { artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 };
    expect(draftChanged(subject, draft)).toBe(false);
  });
});

describe("validation, in the words of the contract", () => {
  it("says the three parts must add up to the refund", () => {
    const subject = review();
    const draft = initialDraft(subject);
    draft.splits[ID] = { artistPence: 5_000, deliveryPence: 0, goodwillPence: 0 };
    draft.note = "Why";
    expect(validateReview(subject, draft).split[ID]).toBe("The three parts must add up to £60.00.");
  });

  it("treats an empty field as not adding up", () => {
    const subject = review();
    const draft = initialDraft(subject);
    draft.splits[ID] = { artistPence: null, deliveryPence: 0, goodwillPence: 0 };
    expect(validateReview(subject, draft).split[ID]).toBe("The three parts must add up to £60.00.");
  });

  it("refuses an item part above what is left of the sale price", () => {
    const subject = review({ artistRoomPence: 5_000 });
    const draft = initialDraft(subject);
    expect(validateReview(subject, draft).item[ID]).toBe(
      "The item part can't be more than £50.00, what is left of the sale price.",
    );
  });

  it("adds item parts across refunds, as the server does, and names the one that goes over", () => {
    const second = adjustment({
      adjustmentId: "a2000000-1111-4222-8333-444455556666",
      sharePence: 3_000,
      refundPence: 3_000,
      defaultSplit: { artistPence: 3_000, deliveryPence: 0, goodwillPence: 0 },
    });
    const subject = review({ artistRoomPence: 8_000, adjustments: [adjustment(), second] });
    const errors = validateReview(subject, initialDraft(subject));
    expect(errors.item[ID]).toBeUndefined();
    expect(errors.item[second.adjustmentId]).toContain("£80.00");
  });

  it("lists the errors in the order of the fields, each linking to its field", () => {
    const subject = review({ artistRoomPence: 5_000 });
    const draft = initialDraft(subject);
    draft.splits[ID] = { artistPence: 6_000, deliveryPence: 100, goodwillPence: 0 };
    draft.note = "";
    const lines = errorSummary(subject, validateReview(subject, draft));
    expect(lines.map((line) => line.message)).toEqual([
      "The three parts must add up to £60.00.",
      "The item part can't be more than £50.00, what is left of the sale price.",
      "Say why you changed the split.",
    ]);
    expect(lines[0]?.fieldId).toBe(splitFieldId(ID, "artistPence"));
    expect(lines[2]?.fieldId).toBe("refund-review-note");
  });

  it("finds nothing wrong with the proposed split", () => {
    const subject = review();
    expect(validateReview(subject, initialDraft(subject))).toEqual({
      split: {},
      item: {},
      note: null,
    });
  });
});

describe("the adds-up line", () => {
  it("says what the parts come to and whether that matches", () => {
    expect(
      addsUpLine(adjustment(), {
        artistPence: 6_000,
        deliveryPence: 0,
        goodwillPence: 0,
      }),
    ).toEqual({
      text: "Adds up to £60.00 of £60.00",
      matches: true,
    });
    expect(
      addsUpLine(adjustment(), {
        artistPence: 2_500,
        deliveryPence: null,
        goodwillPence: 0,
      }),
    ).toEqual({
      text: "Adds up to £25.00 of £60.00",
      matches: false,
    });
  });
});

describe("what confirming does", () => {
  it("releases the payout at the net after the artist part, and names it on the button", () => {
    const subject = review();
    const outcome = reviewOutcome(subject, initialDraft(subject));
    expect(outcome).toMatchObject({ kind: "release", netPence: 34_000, refundedPence: 6_000 });
    expect(confirmLabel(subject, outcome)).toBe("Confirm and release £340.00");
    expect(reviewSummary(subject, initialDraft(subject))).toEqual({
      title: "Mira Hale will be paid £340.00",
      figures: "Sale £400.00 − LAX fees £0.00 − refunded £60.00",
      note: "Due Fri 18 Dec once the refund period ends",
    });
  });

  it("follows the figures as they are typed", () => {
    const subject = review();
    const draft = initialDraft(subject);
    draft.splits[ID] = { artistPence: 0, deliveryPence: 0, goodwillPence: 6_000 };
    expect(reviewOutcome(subject, draft).netPence).toBe(40_000);
    expect(reviewSummary(subject, draft).title).toBe("Mira Hale will be paid £400.00");
  });

  it("says a payout waiting for delivery becomes due 14 days after it", () => {
    const subject = review({ possessionRecorded: false });
    expect(reviewSummary(subject, initialDraft(subject)).note).toBe(
      "Becomes due 14 days after delivery",
    );
  });

  it("cancels the payout when the artist parts take everything it would have paid", () => {
    const subject = review({
      artistRoomPence: 6_000,
      adjustments: [adjustment({ sharePence: 6_000 })],
    });
    const outcome = reviewOutcome(subject, initialDraft(subject));
    expect(outcome.kind).toBe("cancel");
    expect(confirmLabel(subject, outcome)).toBe("Confirm and cancel payout");
    expect(reviewSummary(subject, initialDraft(subject)).title).toBe(
      "Mira Hale's payout will be cancelled",
    );
  });

  it("only confirms the review while another refund is still on its way", () => {
    const pending = adjustment({
      adjustmentId: "a3000000-1111-4222-8333-444455556666",
      status: "waiting_for_refund",
      refundPence: 2_000,
      sharePence: 2_000,
    });
    const subject = review({ adjustments: [adjustment(), pending] });
    expect(confirmLabel(subject, reviewOutcome(subject, initialDraft(subject)))).toBe(
      "Confirm review",
    );
    expect(reviewNotices(subject)).toEqual([
      {
        tone: "warning",
        title:
          "Another refund on this order, £20.00, is still in progress. You can review this one now; the payout stays on hold until the other one goes through.",
      },
    ]);
  });

  it("only confirms the review while a dispute is open, and says so", () => {
    const subject = review({ disputeOpen: true, holds: ["Refund review", "Dispute"] });
    expect(confirmLabel(subject, reviewOutcome(subject, initialDraft(subject)))).toBe(
      "Confirm review",
    );
    expect(reviewNotices(subject).map((notice) => notice.title)).toEqual([
      "This order has an open dispute. Your review is saved, but the payout stays on hold until the dispute is won or withdrawn.",
    ]);
  });

  it("says what a paid payout owes back, above the recovery threshold only", () => {
    const paid = review({
      status: "paid",
      paidAt: "2026-12-11T10:00:00.000Z",
      holds: [],
      netPence: 40_000,
    });
    const draft = initialDraft(paid);
    expect(reviewOutcome(paid, draft)).toMatchObject({ kind: "owed_back", owedBackPence: 6_000 });
    expect(confirmLabel(paid, reviewOutcome(paid, draft))).toBe("Confirm review");
    expect(reviewSummary(paid, draft).title).toBe(
      "Already paid £400.00 on Fri 11 Dec. Mira Hale owes back £60.00",
    );

    const small = review({
      status: "paid",
      paidAt: "2026-12-11T10:00:00.000Z",
      holds: [],
      adjustments: [
        adjustment({
          sharePence: 2_000,
          refundPence: 2_000,
          defaultSplit: { artistPence: 2_000, deliveryPence: 0, goodwillPence: 0 },
        }),
      ],
    });
    expect(reviewOutcome(small, initialDraft(small))).toMatchObject({
      kind: "reviewed_paid",
      owedBackPence: 0,
    });
  });
});

describe("the request", () => {
  it("sends the versions the reviewer saw and the figures, with no reason for the proposed split", () => {
    const subject = review();
    expect(reviewRequest(subject, { ...initialDraft(subject), note: "ignored" })).toEqual({
      payoutVersion: 3,
      adjustments: [
        { adjustmentId: ID, version: 2, artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 },
      ],
    });
  });

  it("sends the trimmed reason with a changed split", () => {
    const subject = review();
    const draft = initialDraft(subject);
    draft.splits[ID] = { artistPence: 4_000, deliveryPence: 0, goodwillPence: 2_000 };
    draft.note = "  Shared with the artist ";
    expect(reviewRequest(subject, draft)?.note).toBe("Shared with the artist");
  });

  it("sends nothing while a field is empty", () => {
    const subject = review({ adjustments: [notStatedAdjustment] });
    expect(reviewRequest(subject, initialDraft(subject))).toBeNull();
  });
});

describe("the refund lines", () => {
  it("heads a block with the amount, the reason and the day", () => {
    expect(refundHeading(adjustment())).toBe(
      "Refund of £60.00 · Damaged in transit · refunded Mon 14 Dec",
    );
  });

  it("names the purpose when no reason was kept", () => {
    expect(refundHeading(notStatedAdjustment)).toBe(
      "Refund of £60.00 · Not stated · refunded Mon 14 Dec",
    );
  });

  it("reads each refund in the panel's list with where it stands", () => {
    expect(refundListLine(adjustment())).toBe(
      "£60.00 · Damaged in transit · Item · Succeeded Mon 14 Dec",
    );
    expect(refundStatusLabel(adjustment())).toEqual({ label: "Needs review", tone: "warning" });
    expect(refundStatusLabel(adjustment({ status: "refund_failed" })).label).toBe("Refund failed");
    expect(refundStatusLabel(adjustment({ status: "waiting_for_refund" })).label).toBe(
      "Refund in progress",
    );
    const lax = adjustment({
      status: "reviewed",
      purpose: "delivery",
      split: { artistPence: 0, deliveryPence: 1_200, goodwillPence: 0 },
    });
    expect(refundStatusLabel(lax).label).toBe("Paid by LAX");
  });

  it("says who reviewed a refund and when", () => {
    expect(
      reviewedBy(
        adjustment({
          status: "reviewed",
          reviewedByName: "R. Patel",
          reviewedAt: "2026-12-15T09:00:00.000Z",
        }),
      ),
    ).toBe("Reviewed by R. Patel, Tue 15 Dec");
  });
});

describe("what the dialog shows for each payout", () => {
  it("lets a reviewer review what waits, and a read-only role only look", () => {
    expect(reviewMode(review(), { canReview: true })).toBe("review");
    expect(reviewMode(review(), { canReview: false })).toBe("view_only");
  });

  it("shows what was reviewed once nothing waits, and says when there is nothing", () => {
    const done = review({
      holds: [],
      adjustments: [
        adjustment({
          status: "reviewed",
          split: { artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 },
        }),
      ],
    });
    expect(reviewMode(done, { canReview: true })).toBe("reviewed");
    expect(reviewMode(review({ adjustments: [] }), { canReview: true })).toBe("nothing_to_review");
  });
});

describe("the toast", () => {
  const base = { cancelled: false, owedBack: false, held: false, netPence: 34_000 };
  const held = { ...base, held: true };
  it("says the payout was released", () => {
    expect(reviewToast(base, review())).toBe(
      "Refund reviewed. Payout of £340.00 to Mira Hale released",
    );
  });

  it("says another refund holds it when one is still in progress or failed", () => {
    for (const status of ["waiting_for_refund", "refund_failed"]) {
      expect(
        reviewToast(
          held,
          review({ adjustments: [adjustment({ adjustmentId: "a2", status }), adjustment()] }),
        ),
      ).toBe("Refund reviewed. Payout to Mira Hale is still on hold for another refund");
    }
  });

  it("says the dispute holds it, in the dialog's words, not another refund", () => {
    expect(reviewToast(held, review({ disputeOpen: true }))).toBe(
      "Refund reviewed. Your review is saved, but the payout to Mira Hale stays on hold until the dispute is won or withdrawn",
    );
  });

  it("says when the payout becomes due when delivery is what holds it", () => {
    expect(reviewToast(held, review({ possessionRecorded: false }))).toBe(
      "Refund reviewed. Payout to Mira Hale becomes due 14 days after delivery",
    );
  });

  it("names both when another refund and a dispute hold it", () => {
    expect(
      reviewToast(
        held,
        review({
          disputeOpen: true,
          adjustments: [adjustment({ adjustmentId: "a2", status: "waiting_for_refund" })],
        }),
      ),
    ).toBe(
      "Refund reviewed. Payout to Mira Hale is still on hold for another refund and an open dispute",
    );
  });

  it("does not guess a reason when another block holds it", () => {
    expect(reviewToast(held, review({ holds: ["Refund review", "Cancellation"] }))).toBe(
      "Refund reviewed. Payout to Mira Hale is still on hold",
    );
  });

  it("says cancelled and owed back before anything about holds", () => {
    expect(reviewToast({ ...held, cancelled: true }, review({ disputeOpen: true }))).toBe(
      "Refund reviewed. Payout to Mira Hale cancelled",
    );
    expect(reviewToast({ ...base, owedBack: true }, review({ status: "paid" }))).toBe(
      "Refund reviewed. Mira Hale owes money back on a payout already paid",
    );
  });
});

describe("carrying what was typed over a reload", () => {
  const typed = {
    splits: { [ID]: { artistPence: 4_000, deliveryPence: 0, goodwillPence: 2_000 } },
    note: "Shared",
  };

  it("keeps the typed parts and the reason when the refund is still waiting", () => {
    const before = review();
    const after = review({ payoutVersion: 4, adjustments: [adjustment({ version: 3 })] });
    expect(carryDraft(before, after, typed)).toEqual(typed);
  });

  it("follows a new proposal for parts that were left as proposed", () => {
    const before = review();
    const after = review({
      adjustments: [
        adjustment({ defaultSplit: { artistPence: 0, deliveryPence: 0, goodwillPence: 6_000 } }),
      ],
    });
    expect(carryDraft(before, after, initialDraft(before)).splits[ID]).toEqual({
      artistPence: 0,
      deliveryPence: 0,
      goodwillPence: 6_000,
    });
  });

  it("starts again for a refund whose amount changed, and drops one reviewed meanwhile", () => {
    const before = review();
    const changed = review({
      adjustments: [adjustment({ sharePence: 5_000, refundPence: 5_000 })],
    });
    expect(carryDraft(before, changed, typed).splits[ID]).toEqual({
      artistPence: 6_000,
      deliveryPence: 0,
      goodwillPence: 0,
    });
    const reviewed = review({ adjustments: [adjustment({ status: "reviewed" })] });
    expect(carryDraft(before, reviewed, typed).splits).toEqual({});
  });
});

describe("when the error summary shows", () => {
  it("is for two or more problems; one is shown on its field alone", () => {
    expect(showsErrorSummary([{ fieldId: "a" }])).toBe(false);
    expect(showsErrorSummary([{ fieldId: "a" }, { fieldId: "b" }])).toBe(true);
  });
});

describe("what is kept while signing in again", () => {
  const typed = {
    splits: {
      [adjustment().adjustmentId]: { artistPence: 4_000, deliveryPence: 0, goodwillPence: 2_000 },
    },
    note: "Shared",
  };
  const kept = (payoutId = review().payoutId) =>
    parseSavedReview(JSON.parse(JSON.stringify(saveReview(payoutId, review(), typed))));

  it("reads back what it kept, and nothing malformed", () => {
    expect(kept()?.draft).toEqual(typed);
    expect(parseSavedReview(null)).toBeNull();
    expect(parseSavedReview({ payoutId: 1 })).toBeNull();
    expect(
      parseSavedReview({
        ...saveReview("p", review(), typed),
        draft: { splits: { a: { artistPence: -5, deliveryPence: 0, goodwillPence: 0 } }, note: "" },
      }),
    ).toBeNull();
  });

  it("puts the typed figures back when the versions are the ones shown", () => {
    expect(restoreReview(kept(), review().payoutId, review())).toEqual({
      draft: typed,
      changed: false,
    });
  });

  it("brings nothing back for another payout, or when nothing was kept", () => {
    expect(restoreReview(kept("other"), review().payoutId, review())).toBeNull();
    expect(restoreReview(null, review().payoutId, review())).toBeNull();
  });

  it("keeps only what still applies, and says the figures changed, when a version moved", () => {
    const moved = review({ payoutVersion: 4, adjustments: [adjustment({ version: 3 })] });
    expect(restoreReview(kept(), review().payoutId, moved)).toEqual({
      draft: { splits: typed.splits, note: "Shared" },
      changed: true,
    });
    const reshaped = review({
      payoutVersion: 4,
      adjustments: [
        adjustment({
          version: 3,
          sharePence: 5_000,
          refundPence: 5_000,
          defaultSplit: { artistPence: 5_000, deliveryPence: 0, goodwillPence: 0 },
        }),
      ],
    });
    expect(restoreReview(kept(), review().payoutId, reshaped)?.draft.splits).toEqual({
      [adjustment().adjustmentId]: { artistPence: 5_000, deliveryPence: 0, goodwillPence: 0 },
    });
  });

  it("returns to the payout's panel with the dialog asked for, keeping the list's own query", () => {
    expect(reviewReturnSearch("?view=refund_review&q=mira", "p1", "payout")).toBe(
      "?view=refund_review&q=mira&payout=p1&review=1",
    );
    expect(reviewReturnSearch("?payout=p1&review=1", "p1", "payout")).toBe("?payout=p1&review=1");
    expect(reviewReturnSearch("", "p1", "payout")).toBe("?payout=p1&review=1");
  });
});
