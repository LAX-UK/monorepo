import { describe, expect, it } from "vitest";
import { describePayoutHolds } from "./payout-holds.js";

const none = {
  blockedReason: null,
  refundAdjustmentStatuses: [],
  openDispute: false,
  disputeClosedForReview: false,
};

describe("describePayoutHolds", () => {
  it("has no reason for a payout nothing holds", () => {
    expect(describePayoutHolds(none)).toEqual([]);
  });

  it("names the payout's own block", () => {
    expect(describePayoutHolds({ ...none, blockedReason: "pending_possession" })).toEqual([
      "Waiting for delivery",
    ]);
    expect(describePayoutHolds({ ...none, blockedReason: "clawback" })).toEqual(["Owed back"]);
    expect(describePayoutHolds({ ...none, blockedReason: "print_swapped" })).toEqual([
      "Print swapped",
    ]);
  });

  it("names each refund adjustment that holds, and none that is settled", () => {
    expect(
      describePayoutHolds({
        ...none,
        refundAdjustmentStatuses: [
          "to_review",
          "waiting_for_refund",
          "reviewed",
          "applied",
          "void",
        ],
      }),
    ).toEqual(["Refund in progress", "Refund review"]);
  });

  it("lists a delivery block, a refund and a dispute together, in a fixed order, once each", () => {
    expect(
      describePayoutHolds({
        blockedReason: "pending_possession",
        refundAdjustmentStatuses: ["to_review", "to_review", "refund_failed"],
        openDispute: true,
        disputeClosedForReview: false,
      }),
    ).toEqual(["Waiting for delivery", "Refund failed", "Refund review", "Dispute"]);
  });

  it("names a dispute closed for review after a dispute, before the payout's own block", () => {
    expect(describePayoutHolds({ ...none, disputeClosedForReview: true })).toEqual([
      "Dispute review",
    ]);
    expect(
      describePayoutHolds({
        blockedReason: "cancellation",
        refundAdjustmentStatuses: ["to_review"],
        openDispute: true,
        disputeClosedForReview: true,
      }),
    ).toEqual(["Refund review", "Dispute", "Dispute review", "Cancellation"]);
  });

  it("still names a dispute or a refund review recorded only on the block", () => {
    expect(describePayoutHolds({ ...none, blockedReason: "dispute" })).toEqual(["Dispute"]);
    expect(describePayoutHolds({ ...none, blockedReason: "refund_review" })).toEqual([
      "Refund review",
    ]);
  });

  it("counts the dispute once when the block and the dispute both say so", () => {
    expect(describePayoutHolds({ ...none, blockedReason: "dispute", openDispute: true })).toEqual([
      "Dispute",
    ]);
  });

  it("leaves out a block that is not holding money", () => {
    expect(describePayoutHolds({ ...none, blockedReason: "dispute_lost" })).toEqual([]);
    expect(describePayoutHolds({ ...none, blockedReason: "something_new" })).toEqual([]);
  });
});
