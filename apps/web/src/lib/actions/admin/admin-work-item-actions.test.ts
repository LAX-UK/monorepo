import { beforeEach, describe, expect, it, vi } from "vitest";

const release = vi.hoisted(() => vi.fn());
const refundHeld = vi.hoisted(() => vi.fn());
const refundBlocked = vi.hoisted(() => vi.fn());
const markHandled = vi.hoisted(() => vi.fn());
const rejectSubmission = vi.hoisted(() => vi.fn());
const declineReport = vi.hoisted(() => vi.fn());
const rejectRegistration = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/observability/instrument-server-action", () => ({
  instrumentServerAction: async (_name: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/auth/assert-admin-action-capability", () => ({
  denyUnlessAdminCapability: async () => null,
}));
vi.mock("@/lib/admin/dashboard/dashboard-telemetry", () => ({
  recordDashboardTelemetry: vi.fn(),
}));
vi.mock("@/lib/data/write-container.server", () => ({
  getWriteContainer: () => ({
    adminConditionReports: { decline: declineReport },
    adminSaleRegistrations: { reject: rejectRegistration },
  }),
}));
vi.mock("@/lib/actions/admin-submissions", () => ({
  adminRejectSubmissionResultAction: rejectSubmission,
}));
vi.mock("@/lib/actions/admin/admin-manual-review", () => ({
  releaseManualReviewPaymentResultAction: release,
  refundManualReviewPaymentResultAction: refundHeld,
}));
vi.mock("@/lib/actions/admin/admin-blocked-capture", () => ({
  markUnappliedMoneyHandledResultAction: markHandled,
  refundBlockedCaptureResultAction: refundBlocked,
  reinstateBlockedCaptureResultAction: vi.fn(),
}));
vi.mock("@/lib/auth/guards.server", () => ({ requireAuthenticatedUser: vi.fn() }));

const { executeWorkItemActionAction } = await import("./admin-work-item-actions");

const REASON = "Buyer paid twice, refunding the duplicate payment.";
const refundInput = (notes?: string) => ({
  itemId: "payment_manual_review:payment-one",
  kind: "payment_manual_review",
  action: "refund",
  ...(notes ? { notes } : {}),
});

describe("work inbox: payments held for manual review", () => {
  beforeEach(() => {
    release.mockReset();
    refundHeld.mockReset();
  });

  it("releases through the payment page's own action", async () => {
    release.mockResolvedValue({ ok: true, data: undefined });

    const result = await executeWorkItemActionAction({
      itemId: "payment_manual_review:payment-one",
      kind: "payment_manual_review",
      action: "capture",
    });

    expect(result.ok).toBe(true);
    expect(release).toHaveBeenCalledWith("payment-one", {});
  });

  it("refunds through the payment page's own action, with the reason as typed", async () => {
    refundHeld.mockResolvedValue({ ok: true, data: undefined });

    const result = await executeWorkItemActionAction(refundInput(REASON));

    expect(result.ok).toBe(true);
    expect(refundHeld).toHaveBeenCalledWith("payment-one", { reason: REASON });
  });

  it("hands the page action's failure back unchanged, so a stale item reads the same", async () => {
    release.mockResolvedValue({
      ok: false,
      error: "Payment is not in manual review",
      status: 409,
    });

    const result = await executeWorkItemActionAction({
      itemId: "payment_manual_review:payment-one",
      kind: "payment_manual_review",
      action: "capture",
    });

    expect(result).toMatchObject({ ok: false, error: "Payment is not in manual review" });
  });

  it("passes the step-up code through so the inbox can ask for a fresh sign-in", async () => {
    refundHeld.mockResolvedValue({
      ok: false,
      error: "Recent sign-in required",
      status: 403,
      errorCode: "step_up_required",
    });

    const result = await executeWorkItemActionAction(refundInput(REASON));

    expect(result).toMatchObject({ ok: false, errorCode: "step_up_required" });
  });

  it("does not release or refund an item of another kind", async () => {
    const other = { itemId: "invoice:inv-1", kind: "sold_lot_without_invoice" };
    expect((await executeWorkItemActionAction({ ...other, action: "capture" })).ok).toBe(false);
    expect(
      (await executeWorkItemActionAction({ ...other, action: "refund", notes: REASON })).ok,
    ).toBe(false);
    expect(release).not.toHaveBeenCalled();
    expect(refundHeld).not.toHaveBeenCalled();
  });
});

describe("work inbox: refund of a blocked capture", () => {
  it("sends the dialog's idempotency key with the reason", async () => {
    refundBlocked.mockResolvedValue({ ok: true, data: undefined });

    const result = await executeWorkItemActionAction({
      itemId: "payment_capture_blocked:pay-9",
      kind: "payment_capture_blocked",
      action: "refund",
      notes: REASON,
      idempotencyKey: "dialog-key-9",
    });

    expect(result.ok).toBe(true);
    expect(refundBlocked).toHaveBeenCalledWith("pay-9", {
      reason: REASON,
      idempotencyKey: "dialog-key-9",
    });
  });
});

describe("work inbox: mark unapplied money handled", () => {
  it("sends the whole task key (it holds colons) and the reason", async () => {
    markHandled.mockResolvedValue({ ok: true, data: undefined });
    const result = await executeWorkItemActionAction({
      itemId: "payment_money_unapplied:invoice_already_paid:pi_123",
      kind: "payment_money_unapplied",
      action: "mark_handled",
      notes: REASON,
    });
    expect(result.ok).toBe(true);
    expect(markHandled).toHaveBeenCalledWith("invoice_already_paid:pi_123", { reason: REASON });
  });
});

const CANNED = "Rejected from dashboard inbox";

describe("work inbox decisions that tell a customer", () => {
  beforeEach(() => {
    rejectSubmission.mockReset();
    declineReport.mockReset();
    rejectRegistration.mockReset();
  });

  it("refuses to reject a submission without a reason, so no canned text reaches the seller", async () => {
    const result = await executeWorkItemActionAction({
      itemId: "submission:sub-1",
      kind: "submission_review",
      action: "reject",
    });
    expect(result.ok).toBe(false);
    expect(rejectSubmission).not.toHaveBeenCalled();
  });

  it("refuses a rejection reason shorter than the full screen accepts", async () => {
    const result = await executeWorkItemActionAction({
      itemId: "submission:sub-1",
      kind: "submission_review",
      action: "reject",
      notes: "Too short",
    });
    expect(result.ok).toBe(false);
    expect(rejectSubmission).not.toHaveBeenCalled();
  });

  it("refuses a blank reason too", async () => {
    const result = await executeWorkItemActionAction({
      itemId: "submission:sub-1",
      kind: "submission_review",
      action: "reject",
      notes: "   ",
    });
    expect(result.ok).toBe(false);
    expect(rejectSubmission).not.toHaveBeenCalled();
  });

  it("rejects a submission with the written reason, and only that", async () => {
    rejectSubmission.mockResolvedValue({ ok: true });
    const reason = "The photographs are too small to assess";
    const result = await executeWorkItemActionAction({
      itemId: "submission:sub-1",
      kind: "submission_review",
      action: "reject",
      notes: reason,
    });
    expect(result.ok).toBe(true);
    expect(rejectSubmission).toHaveBeenCalledWith("sub-1", { rejectionReason: reason });
    expect(JSON.stringify(rejectSubmission.mock.calls)).not.toContain(CANNED);
  });

  it("refuses to decline a condition report without a reason", async () => {
    const result = await executeWorkItemActionAction({
      itemId: "condition_report:req-1",
      kind: "condition_report",
      action: "decline",
    });
    expect(result.ok).toBe(false);
    expect(declineReport).not.toHaveBeenCalled();
  });

  it("declines a condition report with the written reason", async () => {
    declineReport.mockResolvedValue({ ok: true, data: undefined });
    const result = await executeWorkItemActionAction({
      itemId: "condition_report:req-1",
      kind: "condition_report",
      action: "decline",
      notes: "The lot has been withdrawn",
    });
    expect(result.ok).toBe(true);
    expect(declineReport).toHaveBeenCalledWith("req-1", "The lot has been withdrawn");
  });

  it("refuses to reject a registration without a reason", async () => {
    const result = await executeWorkItemActionAction({
      itemId: "sale_registration:reg-1",
      kind: "sale_registration",
      action: "reject_registration",
      saleId: "sale-1",
      registrationId: "reg-1",
    });
    expect(result.ok).toBe(false);
    expect(rejectRegistration).not.toHaveBeenCalled();
  });

  it("does not approve a submission from the inbox: that needs its review screen", async () => {
    const result = await executeWorkItemActionAction({
      itemId: "submission:sub-1",
      kind: "submission_review",
      action: "approve",
    });
    expect(result.ok).toBe(false);
  });
});
