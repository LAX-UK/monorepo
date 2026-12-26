import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import { describe, expect, it, vi } from "vitest";
import { ShopApiError } from "../../errors/shop-api-error.js";
import type {
  OpenAdjustmentRecord,
  PayoutAfterReview,
  PayoutForReview,
  PayoutRefundReviewRepository,
} from "../ports/payout-refund-review.repository.js";
import type { ShopAdminAuditRecord } from "../ports/shop-admin-audit.writer.js";
import { reviewPayoutRefund } from "./review-payout-refund.service.js";

const PAYOUT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORDER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ADJ = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const REFUND = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const payout = (over: Partial<PayoutForReview> = {}): PayoutForReview => ({
  payoutId: PAYOUT_ID,
  orderId: ORDER_ID,
  payeeName: "Mira Hale",
  status: "due",
  version: 3,
  blockedReason: null,
  grossPence: 40_000,
  deductionsPence: 0,
  refundedPence: 0,
  reviewedArtistPence: 0,
  ...over,
});

const adjustment = (over: Partial<OpenAdjustmentRecord> = {}): OpenAdjustmentRecord => ({
  adjustmentId: ADJ,
  refundId: REFUND,
  version: 2,
  sharePence: 6_000,
  defaultSplit: { artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 },
  ...over,
});

function setup(
  options: {
    payout?: PayoutForReview | null;
    open?: OpenAdjustmentRecord[];
    saved?: boolean;
    after?: Partial<PayoutAfterReview>;
  } = {},
) {
  const calls: string[] = [];
  const repository: PayoutRefundReviewRepository = {
    lockPayout: vi.fn(async () => {
      calls.push("lock");
      return options.payout === undefined ? payout() : options.payout;
    }),
    openAdjustments: vi.fn(async () => options.open ?? [adjustment()]),
    markReviewed: vi.fn(async () => {
      calls.push("markReviewed");
      return options.saved ?? true;
    }),
    applyOutcome: vi.fn(async () => {
      calls.push("applyOutcome");
    }),
    payoutAfterReview: vi.fn(async () => ({
      status: "due",
      refundedPence: 6_000,
      netPence: 34_000,
      held: false,
      ...options.after,
    })),
  };
  const audits: ShopAdminAuditRecord[] = [];
  const audit = {
    append: vi.fn(async (record: ShopAdminAuditRecord) => {
      audits.push(record);
    }),
  };
  return { repository, audit, audits, calls };
}

const command = (over: Record<string, unknown> = {}) => ({
  payoutId: PAYOUT_ID,
  payoutVersion: 3,
  adjustments: [
    { adjustmentId: ADJ, version: 2, artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 },
  ],
  actorSubjectId: "finance-1",
  now: new Date("2026-12-15T10:00:00Z"),
  ...over,
});

async function refused(promise: Promise<unknown>): Promise<ShopApiError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ShopApiError);
  return error as ShopApiError;
}

describe("reviewPayoutRefund", () => {
  it("confirms the proposed split: writes the review, the net, and the timeline sentence", async () => {
    const { repository, audit, audits, calls } = setup();
    const result = await reviewPayoutRefund({ repository, audit }, command());

    expect(result).toEqual({
      payoutId: PAYOUT_ID,
      status: "due",
      refundedPence: 6_000,
      netPence: 34_000,
      cancelled: false,
      owedBack: false,
      held: false,
    });
    expect(calls).toEqual(["lock", "markReviewed", "applyOutcome"]);
    expect(repository.markReviewed).toHaveBeenCalledWith({
      reviews: [
        {
          adjustmentId: ADJ,
          version: 2,
          split: { artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 },
        },
      ],
      note: null,
      reviewerSubjectId: "finance-1",
      now: new Date("2026-12-15T10:00:00Z"),
    });
    expect(repository.applyOutcome).toHaveBeenCalledWith(PAYOUT_ID, { kind: "rewrite_net" });

    const timeline = audits.find((row) => row.action === "refund_reviewed");
    expect(timeline).toMatchObject({
      targetType: "shop_order",
      targetId: ORDER_ID,
      capability: "payout.mark_paid",
      actorSubjectId: "finance-1",
    });
    expect(timeline?.afterJson?.summary).toBe(
      "Refund reviewed: £60.00 off Mira Hale's payout, £0.00 paid by LAX",
    );
    expect(audits.find((row) => row.action === "refund_adjustment.reviewed")).toMatchObject({
      targetType: "shop_payout_refund_adjustment",
      targetId: ADJ,
      beforeJson: { status: "to_review", refundId: REFUND },
      afterJson: { status: "reviewed", changed: false },
    });
  });

  it("keeps the reason with the review and on the timeline when the split was changed", async () => {
    const { repository, audit, audits } = setup();
    await reviewPayoutRefund(
      { repository, audit },
      command({
        adjustments: [
          {
            adjustmentId: ADJ,
            version: 2,
            artistPence: 4_000,
            deliveryPence: 0,
            goodwillPence: 2_000,
          },
        ],
        note: " Artist agreed to share the cost ",
      }),
    );
    expect(repository.markReviewed).toHaveBeenCalledWith(
      expect.objectContaining({ note: "Artist agreed to share the cost" }),
    );
    expect(audits.find((row) => row.action === "refund_reviewed")?.afterJson).toMatchObject({
      summary:
        "Refund reviewed: £40.00 off Mira Hale's payout, £20.00 paid by LAX with a change: Artist agreed to share the cost",
      changed: true,
    });
  });

  it("refuses a change with no reason before writing anything", async () => {
    const { repository, audit, audits } = setup();
    const error = await refused(
      reviewPayoutRefund(
        { repository, audit },
        command({
          adjustments: [
            {
              adjustmentId: ADJ,
              version: 2,
              artistPence: 0,
              deliveryPence: 0,
              goodwillPence: 6_000,
            },
          ],
        }),
      ),
    );
    expect(error).toMatchObject({
      statusCode: 400,
      code: SHOP_API_ERROR_CODES.VALIDATION,
      message: "Say why you changed the split.",
    });
    expect(repository.markReviewed).not.toHaveBeenCalled();
    expect(audits).toEqual([]);
  });

  it("answers 409 figures_changed for a stale version, before writing anything", async () => {
    const { repository, audit, audits } = setup();
    const error = await refused(
      reviewPayoutRefund({ repository, audit }, command({ payoutVersion: 2 })),
    );
    expect(error).toMatchObject({ statusCode: 409, code: SHOP_API_ERROR_CODES.FIGURES_CHANGED });
    expect(repository.markReviewed).not.toHaveBeenCalled();
    expect(audits).toEqual([]);
  });

  it("answers 409 figures_changed when a write finds the adjustment moved on, and records nothing", async () => {
    const { repository, audit, audits } = setup({ saved: false });
    const error = await refused(reviewPayoutRefund({ repository, audit }, command()));
    expect(error).toMatchObject({ statusCode: 409, code: SHOP_API_ERROR_CODES.FIGURES_CHANGED });
    expect(repository.applyOutcome).not.toHaveBeenCalled();
    expect(audits).toEqual([]);
  });

  it("answers 404 for a payout that does not exist", async () => {
    const { repository, audit } = setup({ payout: null });
    const error = await refused(reviewPayoutRefund({ repository, audit }, command()));
    expect(error.statusCode).toBe(404);
  });

  it("cancels the payout when the artist parts reach the sale price", async () => {
    const { repository, audit, audits } = setup({
      payout: payout({ grossPence: 6_000 }),
      after: { status: "cancelled", refundedPence: 6_000, netPence: 0 },
    });
    const result = await reviewPayoutRefund({ repository, audit }, command());
    expect(repository.applyOutcome).toHaveBeenCalledWith(PAYOUT_ID, { kind: "cancel" });
    expect(result).toMatchObject({ cancelled: true, status: "cancelled", netPence: 0 });
    expect(audits.find((row) => row.action === "refund_reviewed")?.afterJson).toMatchObject({
      payoutCancelled: true,
    });
  });

  it("records an amount owed back on a paid payout and leaves its net alone", async () => {
    const { repository, audit, audits } = setup({
      payout: payout({ status: "paid" }),
      after: { status: "paid", refundedPence: 0, netPence: 40_000 },
    });
    const result = await reviewPayoutRefund({ repository, audit }, command());
    expect(repository.applyOutcome).toHaveBeenCalledWith(PAYOUT_ID, { kind: "owed_back" });
    expect(result).toMatchObject({ owedBack: true, cancelled: false, netPence: 40_000 });
    expect(audits.find((row) => row.action === "refund_reviewed")?.afterJson).toMatchObject({
      owedBackPence: 6_000,
    });
  });

  it("owes nothing back on a paid payout for an amount LAX absorbs", async () => {
    const { repository, audit } = setup({
      payout: payout({ status: "paid" }),
      open: [
        adjustment({
          sharePence: 2_000,
          defaultSplit: { artistPence: 2_000, deliveryPence: 0, goodwillPence: 0 },
        }),
      ],
    });
    const result = await reviewPayoutRefund(
      { repository, audit },
      command({
        adjustments: [
          { adjustmentId: ADJ, version: 2, artistPence: 2_000, deliveryPence: 0, goodwillPence: 0 },
        ],
      }),
    );
    expect(repository.applyOutcome).toHaveBeenCalledWith(PAYOUT_ID, { kind: "none" });
    expect(result.owedBack).toBe(false);
  });

  it("takes off the owed-back mark the refund's proposal left when finance moves it all to LAX", async () => {
    const { repository, audit } = setup({
      payout: payout({ status: "paid", blockedReason: "clawback" }),
    });
    const result = await reviewPayoutRefund(
      { repository, audit },
      command({
        adjustments: [
          { adjustmentId: ADJ, version: 2, artistPence: 0, deliveryPence: 0, goodwillPence: 6_000 },
        ],
        note: "LAX absorbs it",
      }),
    );
    expect(repository.applyOutcome).toHaveBeenCalledWith(PAYOUT_ID, { kind: "clear_owed_back" });
    expect(result.owedBack).toBe(false);
  });

  it("reports that the payout is still held when something else holds it", async () => {
    const { repository, audit } = setup({ after: { held: true } });
    expect((await reviewPayoutRefund({ repository, audit }, command())).held).toBe(true);
  });
});
