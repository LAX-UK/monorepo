import { describe, expect, it } from "vitest";
import {
  DEFAULT_FOUR_EYES_THRESHOLD_MINOR,
  approvalStillValid,
  batchNeedsApproval,
  evaluateApprover,
  outsideStripeApprovalStanding,
  outsideStripeApprovalWindow,
  paymentNeedsApproval,
} from "./payout-approvals.js";
import { PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_MINOR } from "./payout-send-now.js";
import { londonWorkingCalendar } from "./working-hours.js";

describe("thresholds", () => {
  it("defaults to the figure Send now already uses", () => {
    expect(DEFAULT_FOUR_EYES_THRESHOLD_MINOR).toBe(PAYOUT_SEND_NOW_APPROVAL_THRESHOLD_MINOR);
    expect(DEFAULT_FOUR_EYES_THRESHOLD_MINOR).toBe(1_000_000);
  });

  it.each([
    [999_999, false],
    [1_000_000, true],
    [1_000_001, true],
    [0, false],
  ])("payment of %i needs approval: %s", (net, needs) => {
    expect(paymentNeedsApproval(net, 1_000_000)).toBe(needs);
  });

  it.each([
    [999_999, false],
    [1_000_000, true],
  ])("batch total %i needs approval: %s", (total, needs) => {
    expect(batchNeedsApproval(total, 1_000_000)).toBe(needs);
  });
});

describe("evaluateApprover", () => {
  it("accepts a different person", () => {
    expect(evaluateApprover({ role: "payment", requesterId: "a", approverId: "b" })).toEqual({
      ok: true,
    });
    expect(evaluateApprover({ role: "adjustment", requesterId: "a", approverId: "b" })).toEqual({
      ok: true,
    });
  });

  it("refuses the requester approving their own payment", () => {
    expect(evaluateApprover({ role: "payment", requesterId: "a", approverId: "a" })).toEqual({
      ok: false,
      code: "approver_is_requester",
      message: "You asked for this payment, so someone else needs to approve it.",
    });
  });

  it("refuses the person who added an adjustment approving it", () => {
    expect(evaluateApprover({ role: "adjustment", requesterId: "a", approverId: "a" })).toEqual({
      ok: false,
      code: "approver_is_adjuster",
      message: "You added this adjustment, so someone else needs to approve it.",
    });
  });
});

describe("approvalStillValid", () => {
  const approved = { netMinor: 1_178_000, lineIds: ["a", "b"] };

  it("holds for the same figures, whatever the line order", () => {
    expect(approvalStillValid(approved, { netMinor: 1_178_000, lineIds: ["b", "a"] })).toBe(true);
  });

  it.each([
    ["net changed", { netMinor: 1_178_001, lineIds: ["a", "b"] }],
    ["a line added", { netMinor: 1_178_000, lineIds: ["a", "b", "c"] }],
    ["a line removed", { netMinor: 1_178_000, lineIds: ["a"] }],
    ["a line swapped", { netMinor: 1_178_000, lineIds: ["a", "c"] }],
  ])("is void when %s", (_name, current) => {
    expect(approvalStillValid(approved, current)).toBe(false);
  });
});

describe("outside-Stripe approval window", () => {
  it.each([
    // Mon 30 Nov: remind Fri 4 Dec (4th working day), lapse Mon 7 Dec (5th).
    ["2026-11-30", "2026-12-04", "2026-12-07"],
    // Approved Wed 16 Dec: 17,18,21,22 = 4th; 23 = 5th.
    ["2026-12-16", "2026-12-22", "2026-12-23"],
    // Across Christmas: Tue 22 Dec: 23, 24, 29, 30 = 4th; 31 Dec = 5th.
    ["2026-12-22", "2026-12-30", "2026-12-31"],
    // Over the new year: Mon 28 Dec is a holiday; Wed 30 Dec: 31, 4 Jan, 5, 6 = 4th; 7 Jan = 5th.
    ["2026-12-30", "2027-01-06", "2027-01-07"],
  ])("approved %s: remind %s, lapses %s", (approvedOn, remindOn, validUntil) => {
    expect(outsideStripeApprovalWindow(approvedOn)).toEqual({ remindOn, validUntil });
  });

  it("follows the calendar it is given, so a one-off holiday moves the window", () => {
    const calendar = londonWorkingCalendar(["2026-12-02"]);
    expect(outsideStripeApprovalWindow("2026-11-30", calendar)).toEqual({
      remindOn: "2026-12-07",
      validUntil: "2026-12-08",
    });
    expect(outsideStripeApprovalStanding("2026-11-30", "2026-12-08", calendar)).toBe("remind");
    expect(outsideStripeApprovalStanding("2026-11-30", "2026-12-09", calendar)).toBe("lapsed");
  });

  it("is current, then due for a reminder, then lapsed", () => {
    const approvedOn = "2026-11-30";
    expect(outsideStripeApprovalStanding(approvedOn, "2026-11-30")).toBe("current");
    expect(outsideStripeApprovalStanding(approvedOn, "2026-12-03")).toBe("current");
    expect(outsideStripeApprovalStanding(approvedOn, "2026-12-04")).toBe("remind");
    expect(outsideStripeApprovalStanding(approvedOn, "2026-12-07")).toBe("remind");
    expect(outsideStripeApprovalStanding(approvedOn, "2026-12-08")).toBe("lapsed");
  });
});
