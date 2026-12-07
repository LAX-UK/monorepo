import type { Database } from "@auction/db";
import type { IPayoutRepository } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { transactionRunnerFromDb } from "../../test/transaction-runner-from-db.js";
import { PayoutAdjustmentService } from "./payout-adjustment.service.js";

function scheduledPayout(failureReason: string | null = null) {
  return {
    id: "po-open",
    legalEntityId: "00000000-0000-4000-8000-000000000001",
    periodStart: new Date(),
    periodEnd: new Date(),
    grossAmount: "-20.00",
    platformFee: "0.00",
    stripeFee: "0.00",
    netAmount: "-20.00",
    currency: "GBP",
    status: "scheduled" as const,
    stripeTransferId: null,
    xeroBillId: null,
    failureReason,
    processedAt: null,
    statementUrl: null,
    statementGenerationError: null,
    createdAt: new Date(),
  };
}

/** A repository whose seller has `openPayout` scheduled, with a refund line for `pay_1` on it. */
function fakeRepo(openPayout: ReturnType<typeof scheduledPayout>): IPayoutRepository {
  return {
    findOpenPayoutForEntity: vi.fn().mockResolvedValue(openPayout),
    lockOpenPayoutsForEntities: vi.fn().mockResolvedValue(undefined),
    lockOpenPayoutSlot: vi.fn().mockResolvedValue(undefined),
    listLegalEntityIdsWithHeldLines: vi.fn().mockResolvedValue([]),
    listHeldLineTotals: vi.fn().mockResolvedValue([]),
    hasHeldLines: vi.fn().mockResolvedValue(false),
    hasHeldSaleLine: vi.fn().mockResolvedValue(false),
    hasLineTransfers: vi.fn().mockResolvedValue(false),
    findLineLocation: vi.fn().mockResolvedValue(null),
    findPayoutFreezeFacts: vi.fn().mockResolvedValue(null),
    listDisbursementsOfPayout: vi.fn().mockResolvedValue([]),
    findPaymentOpenFacts: vi
      .fn()
      .mockResolvedValue({ disputeOpen: false, disputeLost: false, refundOpen: false }),
    holdLinesOfPayment: vi.fn().mockResolvedValue([]),
    joinHeldLinesOfPayment: vi.fn().mockResolvedValue([]),
    takeBackHeldLines: vi.fn().mockResolvedValue([]),
    findOpenPayoutPosition: vi.fn().mockResolvedValue({ state: "open", payout: openPayout }),
    sumSellerTermsOfPayout: vi.fn().mockResolvedValue(null),
    extendPeriodEnd: vi.fn().mockResolvedValue(undefined),
    holdLine: vi.fn().mockResolvedValue(true),
    joinHeldLinesToPayout: vi.fn().mockResolvedValue(0),
    lineExistsForSourceEvent: vi.fn().mockResolvedValue(false),
    findLineIdBySourceEvent: vi.fn().mockResolvedValue(null),
    sumReversedOfPayout: vi.fn().mockResolvedValue(0),
    findLineForPaymentAndKind: vi.fn().mockResolvedValue({
      id: "line-refund-1",
      payoutId: "po-open",
      paymentId: "pay_1",
      amount: "-20.00",
      kind: "refund",
      createdByUserId: null,
      note: null,
      createdAt: new Date(),
    }),
    updateLineAmount: vi.fn().mockResolvedValue({
      id: "line-refund-1",
      payoutId: "po-open",
      paymentId: "pay_1",
      amount: "-40.00",
      kind: "refund",
      createdByUserId: null,
      note: null,
      createdAt: new Date(),
    }),
    findById: vi.fn().mockResolvedValue(openPayout),
    listLines: vi.fn().mockResolvedValue([]),
    updateTotals: vi.fn(),
    create: vi.fn(),
    insertLine: vi.fn(),
    tryInsertSaleLine: vi.fn(),
    list: vi.fn(),
    countMatching: vi.fn().mockResolvedValue(0),
    summarizeMatching: vi.fn().mockResolvedValue({
      total: 0,
      scheduled: 0,
      inTransit: 0,
      paid: 0,
      failed: 0,
      reversed: 0,
      clawbackPending: 0,
      totalNet: "0.00",
      readiness: {
        inFlightCount: 0,
        missingTransferRefCount: 0,
        withFailureReasonCount: 0,
        withStatementErrorCount: 0,
        clawbackCount: 0,
        failedCount: 0,
      },
    }),
    countCreatedAtByDay: vi.fn().mockResolvedValue(new Map()),
    findByStripeTransferId: vi.fn(),
    // The open payout, read again under its row lock.
    findByIdForUpdate: vi.fn().mockResolvedValue(openPayout),
    hasLineInUnallocatedDispute: vi.fn().mockResolvedValue(false),
    hasLinePaidOutsideStripe: vi.fn().mockResolvedValue(false),
    lockPayment: vi.fn(),
    lockSettlementForEntity: vi.fn(),
    lockPendingPayments: vi.fn(),
    findUnlinkedCapturedPayments: vi.fn(),
    listLegalEntityIdsWithUnlinkedCapturedPayments: vi.fn(),
    listScheduledPayoutsAwaitingTransfer: vi.fn(),
    listScheduledPayoutsWithNegativeNet: vi.fn().mockResolvedValue([]),
    updateStatus: vi.fn(),
    updateStatusIfCurrent: vi.fn().mockResolvedValue(null),
    updateXeroBillId: vi.fn(),
    reconcileStripeTransfer: vi.fn(),
    setStatementUrl: vi.fn(),
    setStatementGenerationError: vi.fn(),
    clearStatementGenerationError: vi.fn(),
    sumRefundLineCentsForPayment: vi.fn(),
    // Paid out under the old rule: the refund is charged as it stands.
    findSellerClawbackFacts: vi.fn().mockResolvedValue({
      paymentPence: 10_000,
      paidOut: { kind: "old_rule" },
      clawedBackPence: 2000,
      buyerRefundAnsweredPence: 2000,
    }),
  };
}

function serviceOver(repo: IPayoutRepository) {
  const db = {
    transaction: vi.fn(async (fn: (tx: Database) => Promise<void>) => fn(db as Database)),
  } as unknown as Database;
  return new PayoutAdjustmentService(transactionRunnerFromDb(db), repo, (rootRepo) => rootRepo);
}

describe("PayoutAdjustmentService aggregated refund lines", () => {
  it("updates an existing refund line instead of inserting a duplicate", async () => {
    const openPayout = scheduledPayout();
    const repo = fakeRepo(openPayout);
    const svc = serviceOver(repo);

    await svc.addPaymentLineToOpenPayoutOrCreateClawback({
      legalEntityId: openPayout.legalEntityId,
      paymentId: "pay_1",
      amount: "-20.00",
      kind: "refund",
      sourceEventId: "evt_refund_2",
      note: "second partial",
    });

    expect(repo.insertLine).not.toHaveBeenCalled();
    // The line now answers for both refunds: the £20.00 it held and the £20.00 added.
    expect(repo.updateLineAmount).toHaveBeenCalledWith(
      "line-refund-1",
      "-40.00",
      "evt_refund_2",
      4000,
    );
  });
});

describe("PayoutAdjustmentService locks", () => {
  const disputeLine = (legalEntityId: string) => ({
    legalEntityId,
    paymentId: "pay_1",
    amount: "-20.00",
    kind: "dispute" as const,
    sourceEventId: "dispute:dp_1:pay_1:withdrawn",
    note: "Dispute funds withdrawn",
  });

  it("takes the line's payment before the payout, whoever calls", async () => {
    const openPayout = scheduledPayout();
    const repo = fakeRepo(openPayout);

    await serviceOver(repo).addPaymentLineToOpenPayoutOrCreateClawback(
      disputeLine(openPayout.legalEntityId),
    );

    expect(repo.lockPayment).toHaveBeenCalledWith("pay_1");
    const paymentLockedAt =
      vi.mocked(repo.lockPayment).mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY;
    // Then the slot, then the payout rows (the position read locks them).
    const slotLockedAt = vi.mocked(repo.lockOpenPayoutSlot).mock.invocationCallOrder[0] ?? -1;
    const payoutLockedAt = vi.mocked(repo.findOpenPayoutPosition).mock.invocationCallOrder[0] ?? -1;
    expect(paymentLockedAt).toBeLessThan(slotLockedAt);
    expect(slotLockedAt).toBeLessThan(payoutLockedAt);
  });

  it("holds the line for the seller's next payout when, under its lock, the open one's last transfer attempt has an unknown outcome", async () => {
    const seenOpen = scheduledPayout();
    const repo = fakeRepo(seenOpen);
    const frozen = scheduledPayout("stripe_transfer_outcome_unknown: unknown - socket hang up");
    vi.mocked(repo.findOpenPayoutPosition).mockResolvedValue({ state: "frozen", payout: frozen });

    await serviceOver(repo).addPaymentLineToOpenPayoutOrCreateClawback(
      disputeLine(seenOpen.legalEntityId),
    );

    // Nothing lands on a payout whose amount may already have been read, and no second payout opens.
    expect(repo.updateLineAmount).not.toHaveBeenCalled();
    expect(repo.insertLine).not.toHaveBeenCalled();
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.holdLine).toHaveBeenCalledWith(
      expect.objectContaining({
        legalEntityId: seenOpen.legalEntityId,
        kind: "dispute",
        cause: "dispute",
      }),
    );
  });

  describe("several scheduled payouts, until they are combined", () => {
    const older = { ...scheduledPayout(), id: "po-older" };
    const newest = { ...scheduledPayout(), id: "po-newest" };
    const post = async (takingLines: string[]) => {
      const repo = fakeRepo(older);
      vi.mocked(repo.findOpenPayoutPosition).mockResolvedValue({
        state: "needs_combining",
        payouts: [older, newest],
        takingLines,
      });
      vi.mocked(repo.findLineForPaymentAndKind).mockResolvedValue(null);
      await serviceOver(repo).addPaymentLineToOpenPayoutOrCreateClawback(
        disputeLine(older.legalEntityId),
      );
      return repo;
    };

    it("puts the line on the newest of them, never held", async () => {
      const repo = await post(["po-older", "po-newest"]);
      expect(repo.holdLine).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
      expect(repo.insertLine).toHaveBeenCalledWith(
        expect.objectContaining({ payoutId: "po-newest" }),
      );
    });

    it("skips a frozen newest payout and puts the line on the older one that takes lines", async () => {
      const repo = await post(["po-older"]);
      expect(repo.holdLine).not.toHaveBeenCalled();
      expect(repo.insertLine).toHaveBeenCalledWith(
        expect.objectContaining({ payoutId: "po-older" }),
      );
    });

    it("holds the line when every one of them is frozen", async () => {
      const repo = await post([]);
      expect(repo.insertLine).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
      expect(repo.holdLine).toHaveBeenCalledWith(
        expect.objectContaining({ legalEntityId: older.legalEntityId, kind: "dispute" }),
      );
    });
  });

  it("opens a payout when the seller has none, joins what was held first, and adds the line to it", async () => {
    const seenOpen = scheduledPayout();
    const repo = fakeRepo(seenOpen);
    vi.mocked(repo.findOpenPayoutForEntity).mockResolvedValue(null);
    vi.mocked(repo.findOpenPayoutPosition).mockResolvedValue({ state: "none" });
    vi.mocked(repo.create).mockResolvedValue({ ...seenOpen, id: "po-new" });
    const order: string[] = [];
    vi.mocked(repo.joinHeldLinesToPayout).mockImplementation(async () => {
      order.push("join");
      return 1;
    });
    vi.mocked(repo.findLineForPaymentAndKind).mockImplementation(async () => {
      order.push("find");
      return null;
    });

    await serviceOver(repo).addPaymentLineToOpenPayoutOrCreateClawback(
      disputeLine(seenOpen.legalEntityId),
    );

    expect(repo.create).toHaveBeenCalledOnce();
    expect(repo.insertLine).toHaveBeenCalledWith(expect.objectContaining({ payoutId: "po-new" }));
    // Held lines join before the line is looked for, so one for the same payment is added to.
    expect(order).toEqual(["join", "find"]);
  });
});
