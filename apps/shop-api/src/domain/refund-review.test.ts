import { describe, expect, it } from "vitest";
import {
  type OpenAdjustment,
  type ReviewablePayout,
  describeRefundReview,
  planRefundReview,
} from "./refund-review.js";

const payout = (over: Partial<ReviewablePayout> = {}): ReviewablePayout => ({
  status: "due",
  version: 3,
  blockedReason: null,
  grossPence: 40_000,
  deductionsPence: 0,
  refundedPence: 0,
  reviewedArtistPence: 0,
  ...over,
});

const ADJ = "11111111-1111-4111-8111-111111111111";
const ADJ_2 = "22222222-2222-4222-8222-222222222222";

const itemRefund = (over: Partial<OpenAdjustment> = {}): OpenAdjustment => ({
  adjustmentId: ADJ,
  version: 2,
  sharePence: 6_000,
  defaultSplit: { artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 },
  ...over,
});

const send = (
  split: { artistPence: number; deliveryPence: number; goodwillPence: number },
  over: { adjustmentId?: string; version?: number } = {},
) => ({
  adjustmentId: over.adjustmentId ?? ADJ,
  version: over.version ?? 2,
  ...split,
});

const confirmDefault = send({ artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 });

describe("planRefundReview", () => {
  it("confirms the proposed split without a reason and rewrites the net", () => {
    const plan = planRefundReview(payout(), [itemRefund()], {
      payoutVersion: 3,
      adjustments: [confirmDefault],
      note: undefined,
    });
    expect(plan).toMatchObject({
      ok: true,
      changed: false,
      note: null,
      totals: { artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 },
      cancelsPayout: false,
      owedBackPence: 0,
      rewritesNet: true,
    });
  });

  it("drops a reason that explains nothing, when the split is the proposed one", () => {
    const plan = planRefundReview(payout(), [itemRefund()], {
      payoutVersion: 3,
      adjustments: [confirmDefault],
      note: "  just in case ",
    });
    expect(plan).toMatchObject({ ok: true, note: null });
  });

  it("needs a reason when a figure differs from the proposal", () => {
    const changed = send({ artistPence: 4_000, deliveryPence: 0, goodwillPence: 2_000 });
    const without = planRefundReview(payout(), [itemRefund()], {
      payoutVersion: 3,
      adjustments: [changed],
      note: "   ",
    });
    expect(without).toEqual({
      ok: false,
      kind: "invalid",
      message: "Say why you changed the split.",
    });
    const withNote = planRefundReview(payout(), [itemRefund()], {
      payoutVersion: 3,
      adjustments: [changed],
      note: " Artist agreed to share the cost ",
    });
    expect(withNote).toMatchObject({
      ok: true,
      changed: true,
      note: "Artist agreed to share the cost",
      totals: { artistPence: 4_000, goodwillPence: 2_000 },
    });
  });

  it("makes the reviewer choose when the refund had no proposed split, and a reason is optional", () => {
    const open = itemRefund({ defaultSplit: null });
    const plan = planRefundReview(payout(), [open], {
      payoutVersion: 3,
      adjustments: [send({ artistPence: 0, deliveryPence: 0, goodwillPence: 6_000 })],
      note: undefined,
    });
    expect(plan).toMatchObject({ ok: true, changed: false, note: null });
  });

  it("refuses a split that does not add up to the refund's share", () => {
    const plan = planRefundReview(payout(), [itemRefund()], {
      payoutVersion: 3,
      adjustments: [send({ artistPence: 5_000, deliveryPence: 0, goodwillPence: 0 })],
      note: "x",
    });
    expect(plan).toEqual({
      ok: false,
      kind: "invalid",
      message: "The three parts must add up to £60.00.",
    });
  });

  it("refuses an artist part above what is left of the sale price", () => {
    const plan = planRefundReview(
      payout({ refundedPence: 37_000 }),
      [itemRefund({ defaultSplit: null })],
      {
        payoutVersion: 3,
        adjustments: [confirmDefault],
        note: undefined,
      },
    );
    expect(plan).toEqual({
      ok: false,
      kind: "invalid",
      message: "The item part can't be more than £30.00, what is left of the sale price.",
    });
  });

  it("counts LAX fees against what is left of the sale price", () => {
    const plan = planRefundReview(
      payout({ deductionsPence: 39_000 }),
      [itemRefund({ defaultSplit: null })],
      { payoutVersion: 3, adjustments: [confirmDefault], note: undefined },
    );
    expect(plan).toMatchObject({
      ok: false,
      message: "The item part can't be more than £10.00, what is left of the sale price.",
    });
  });

  describe("figures that changed while the reviewer looked", () => {
    const run = (
      p: ReviewablePayout,
      open: OpenAdjustment[],
      adjustments: ReturnType<typeof send>[],
      payoutVersion = 3,
    ) => planRefundReview(p, open, { payoutVersion, adjustments, note: undefined });

    it("a newer payout version", () => {
      expect(run(payout({ version: 4 }), [itemRefund()], [confirmDefault])).toMatchObject({
        ok: false,
        kind: "figures_changed",
      });
    });

    it("a newer adjustment version", () => {
      expect(run(payout(), [itemRefund({ version: 3 })], [confirmDefault])).toMatchObject({
        ok: false,
        kind: "figures_changed",
      });
    });

    it("a refund that arrived since, so the reviewer never saw it", () => {
      const second = itemRefund({ adjustmentId: ADJ_2 });
      expect(run(payout(), [itemRefund(), second], [confirmDefault])).toMatchObject({
        ok: false,
        kind: "figures_changed",
      });
    });

    it("a refund that someone else already reviewed", () => {
      expect(run(payout(), [], [confirmDefault])).toMatchObject({
        ok: false,
        kind: "figures_changed",
      });
    });

    it("the same refund listed twice", () => {
      expect(
        run(
          payout(),
          [itemRefund(), itemRefund({ adjustmentId: ADJ_2 })],
          [confirmDefault, confirmDefault],
        ),
      ).toMatchObject({ ok: false, kind: "figures_changed" });
    });
  });

  it("has nothing to review on a cancelled payout", () => {
    expect(
      planRefundReview(payout({ status: "cancelled" }), [itemRefund()], {
        payoutVersion: 3,
        adjustments: [confirmDefault],
        note: undefined,
      }),
    ).toMatchObject({ ok: false, kind: "not_reviewable" });
  });

  it("cancels the payout when the artist parts reach what the artist would be paid", () => {
    const plan = planRefundReview(
      payout({ grossPence: 6_000 }),
      [itemRefund({ defaultSplit: null })],
      { payoutVersion: 3, adjustments: [confirmDefault], note: undefined },
    );
    expect(plan).toMatchObject({ ok: true, cancelsPayout: true, rewritesNet: true });
  });

  it("does not cancel for a delivery or goodwill refund, whatever its size", () => {
    const plan = planRefundReview(
      payout({ grossPence: 1_200 }),
      [
        itemRefund({
          sharePence: 1_200,
          defaultSplit: { artistPence: 0, deliveryPence: 1_200, goodwillPence: 0 },
        }),
      ],
      {
        payoutVersion: 3,
        adjustments: [send({ artistPence: 0, deliveryPence: 1_200, goodwillPence: 0 })],
        note: undefined,
      },
    );
    expect(plan).toMatchObject({ ok: true, cancelsPayout: false, owedBackPence: 0 });
  });

  describe("a payout that was already paid (the artist owes money back)", () => {
    const paid = (over: Partial<ReviewablePayout> = {}) => payout({ status: "paid", ...over });

    it("keeps the net it was paid at and records what is owed above £25", () => {
      const plan = planRefundReview(paid(), [itemRefund()], {
        payoutVersion: 3,
        adjustments: [confirmDefault],
        note: undefined,
      });
      expect(plan).toMatchObject({
        ok: true,
        rewritesNet: false,
        cancelsPayout: false,
        owedBackPence: 6_000,
      });
    });

    it("absorbs an amount up to £25 and leaves nothing owed", () => {
      const open = itemRefund({
        sharePence: 2_500,
        defaultSplit: { artistPence: 2_500, deliveryPence: 0, goodwillPence: 0 },
      });
      const plan = planRefundReview(paid(), [open], {
        payoutVersion: 3,
        adjustments: [send({ artistPence: 2_500, deliveryPence: 0, goodwillPence: 0 })],
        note: undefined,
      });
      expect(plan).toMatchObject({ ok: true, owedBackPence: 0 });
    });

    it("adds an earlier review the net does not reflect to what is owed", () => {
      const open = itemRefund({
        sharePence: 1_500,
        defaultSplit: { artistPence: 1_500, deliveryPence: 0, goodwillPence: 0 },
      });
      const plan = planRefundReview(paid({ reviewedArtistPence: 2_000 }), [open], {
        payoutVersion: 3,
        adjustments: [send({ artistPence: 1_500, deliveryPence: 0, goodwillPence: 0 })],
        note: undefined,
      });
      expect(plan).toMatchObject({ ok: true, owedBackPence: 3_500 });
    });

    it("counts artist parts reviewed since the payment towards what is left to take", () => {
      const second = itemRefund({
        adjustmentId: ADJ_2,
        sharePence: 30_000,
        defaultSplit: null,
      });
      const review = (artistPence: number) =>
        planRefundReview(paid({ reviewedArtistPence: 30_000 }), [second], {
          payoutVersion: 3,
          adjustments: [
            send(
              { artistPence, deliveryPence: 0, goodwillPence: 30_000 - artistPence },
              { adjustmentId: ADJ_2 },
            ),
          ],
          note: "Agreed with finance",
        });
      expect(review(30_000)).toMatchObject({ ok: false, kind: "invalid" });
      expect(review(10_001)).toMatchObject({ ok: false, kind: "invalid" });
      expect(review(10_000)).toMatchObject({ ok: true, owedBackPence: 40_000 });
    });

    it("keeps what the net already reflects from being counted twice", () => {
      // Reviewed before the payment: in the paid net and in the reviewed total alike.
      const plan = planRefundReview(
        paid({ refundedPence: 5_000, reviewedArtistPence: 5_000 }),
        [itemRefund({ sharePence: 35_000, defaultSplit: null })],
        {
          payoutVersion: 3,
          adjustments: [send({ artistPence: 35_000, deliveryPence: 0, goodwillPence: 0 })],
          note: "Full remainder",
        },
      );
      expect(plan).toMatchObject({ ok: true, owedBackPence: 35_000 });
    });

    it("never cancels the payout, even when the whole sale price is refunded", () => {
      const open = itemRefund({
        sharePence: 40_000,
        defaultSplit: { artistPence: 40_000, deliveryPence: 0, goodwillPence: 0 },
      });
      const plan = planRefundReview(paid(), [open], {
        payoutVersion: 3,
        adjustments: [send({ artistPence: 40_000, deliveryPence: 0, goodwillPence: 0 })],
        note: undefined,
      });
      expect(plan).toMatchObject({ ok: true, cancelsPayout: false, owedBackPence: 40_000 });
    });
  });
});

describe("describeRefundReview", () => {
  it("words the timeline entry as the design does", () => {
    expect(
      describeRefundReview({
        payeeName: "Mira Hale",
        artistPence: 6_000,
        laxPence: 1_200,
        note: null,
      }),
    ).toBe("Refund reviewed: £60.00 off Mira Hale's payout, £12.00 paid by LAX");
  });

  it("adds the reason when the split was changed", () => {
    expect(
      describeRefundReview({
        payeeName: "Mira Hale",
        artistPence: 4_000,
        laxPence: 2_000,
        note: "Artist agreed to share the cost",
      }),
    ).toBe(
      "Refund reviewed: £40.00 off Mira Hale's payout, £20.00 paid by LAX with a change: Artist agreed to share the cost",
    );
  });

  it("still names both amounts when nothing comes off the artist", () => {
    expect(
      describeRefundReview({ payeeName: "Mira Hale", artistPence: 0, laxPence: 1_200, note: null }),
    ).toBe("Refund reviewed: £0.00 off Mira Hale's payout, £12.00 paid by LAX");
  });
});
