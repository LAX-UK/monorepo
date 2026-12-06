import { alwaysClearedSettings, pending, storedSellerTerms } from "@auction/finance-runtime";
import type { IPayoutRepository } from "@auction/persistence/interfaces";
import type { Payout, PayoutLine } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { mockDomainEventSink } from "../test/domain-event-sink-mock.js";
import {
  PayoutNotFoundError,
  PayoutPermissionError,
  PayoutStatusTransitionError,
} from "./interfaces/payout.js";
import type { InitiateTransferResult } from "./interfaces/stripe-connect.js";
import { PayoutService } from "./payout.service.js";
import { previewPending } from "./payout/payout-admin.js";
import type { PayoutServiceDeps } from "./payout/payout-helpers.js";

const ENTITY_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_ENTITY_ID = "00000000-0000-4000-8000-000000000099";
const ACTOR_ID = "user-actor";

function makeRepo(overrides: Partial<IPayoutRepository> = {}): IPayoutRepository {
  const insertLine = overrides.insertLine ?? vi.fn();
  const repo = {
    create: vi.fn(),
    hasLineInUnallocatedDispute: vi.fn().mockResolvedValue(false),
    hasLinePaidOutsideStripe: vi.fn().mockResolvedValue(false),
    insertLine,
    tryInsertSaleLine:
      overrides.tryInsertSaleLine ??
      vi.fn(async (input) => {
        const fn = insertLine as (input: unknown) => Promise<PayoutLine>;
        return fn(input);
      }),
    list: vi.fn().mockResolvedValue([]),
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
    findById: vi.fn().mockResolvedValue(null),
    findByIdForUpdate: vi.fn().mockResolvedValue(null),
    lockSettlementForEntity: vi.fn().mockResolvedValue(undefined),
    lockOpenPayoutSlot: vi.fn().mockResolvedValue(undefined),
    listLegalEntityIdsWithHeldLines: vi.fn().mockResolvedValue([]),
    hasHeldLines: vi.fn().mockResolvedValue(false),
    hasHeldSaleLine: vi.fn().mockResolvedValue(false),
    takeBackHeldLines: vi.fn().mockResolvedValue([]),
    findOpenPayoutPosition: vi.fn().mockResolvedValue({ state: "none" }),
    sumSellerTermsOfPayout: vi.fn().mockResolvedValue(null),
    extendPeriodEnd: vi.fn().mockResolvedValue(undefined),
    holdLine: vi.fn().mockResolvedValue(true),
    joinHeldLinesToPayout: vi.fn().mockResolvedValue(0),
    findByStripeTransferId: vi.fn().mockResolvedValue(null),
    listLines: vi.fn().mockResolvedValue([]),
    findUnlinkedCapturedPayments: vi.fn().mockResolvedValue([]),
    listLegalEntityIdsWithUnlinkedCapturedPayments: vi.fn().mockResolvedValue([]),
    updateTotals: vi.fn(),
    updateStatus: vi.fn(),
    updateStatusIfCurrent: vi.fn().mockResolvedValue(null),
    updateXeroBillId: vi.fn(),
    reconcileStripeTransfer: vi.fn(),
    setStatementUrl: vi.fn(),
    setStatementGenerationError: vi.fn(),
    clearStatementGenerationError: vi.fn(),
    findOpenPayoutForEntity: vi.fn().mockResolvedValue(null),
    lineExistsForSourceEvent: vi.fn().mockResolvedValue(false),
    listScheduledPayoutsAwaitingTransfer: vi.fn().mockResolvedValue([]),
    listScheduledPayoutsWithNegativeNet: vi.fn().mockResolvedValue([]),
    sumRefundLineCentsForPayment: vi.fn().mockResolvedValue(0),
    findSellerClawbackFacts: vi.fn().mockResolvedValue({
      paymentPence: 0,
      paidOut: { kind: "not_paid_out" },
      clawedBackPence: 0,
      buyerRefundAnsweredPence: 0,
    }),
    findLineForPaymentAndKind: vi.fn().mockResolvedValue(null),
    updateLineAmount: vi.fn(),
    ...overrides,
  } as IPayoutRepository;
  if (!overrides.lockPendingPayments) {
    // With nothing racing the run, it holds every payment it then finds.
    repo.lockPendingPayments = vi.fn(async (legalEntityId: string) =>
      (await repo.findUnlinkedCapturedPayments(legalEntityId)).map((p) => p.id),
    );
  }
  return repo;
}

/** Service wired with a pass-through transaction runner that hands the same fake repo to every transaction. */
function serviceFor(repo: IPayoutRepository, publish = vi.fn().mockResolvedValue(undefined)) {
  return new PayoutService(
    repo,
    { runInTransaction: (fn) => fn({} as never) },
    mockDomainEventSink(publish),
    undefined,
    () => repo,
    undefined,
    undefined,
    undefined,
    () => storedSellerTerms(),
    undefined,
    () => alwaysClearedSettings(),
  );
}

function payout(overrides: Partial<Payout> = {}): Payout {
  return {
    id: "po1",
    legalEntityId: ENTITY_ID,
    periodStart: new Date("2026-01-01"),
    periodEnd: new Date("2026-01-31"),
    grossAmount: "1000.00",
    platformFee: "50.00",
    stripeFee: "0.00",
    netAmount: "950.00",
    currency: "GBP",
    status: "scheduled",
    stripeTransferId: null,
    xeroBillId: null,
    failureReason: null,
    processedAt: null,
    statementUrl: null,
    statementGenerationError: null,
    createdAt: new Date("2026-02-01"),
    ...overrides,
  };
}

describe("PayoutService.previewPending", () => {
  it("returns zeros when no captured payments are pending", async () => {
    const repo = makeRepo({
      findUnlinkedCapturedPayments: vi.fn().mockResolvedValue([]),
    });
    const svc = serviceFor(repo);
    await expect(svc.previewPending(ENTITY_ID)).resolves.toEqual({
      sales: [],
      deals: [],
      totals: {
        hammerPence: 0,
        commissionPence: 0,
        commissionVatPence: 0,
        refundChargePence: 0,
        dealsNetPence: 0,
        netPence: 0,
      },
      pendingGross: "0.00",
      pendingPlatformFee: "0.00",
      pendingNet: "0.00",
      paymentCount: 0,
      heldCount: 0,
      currency: "GBP",
      earliestCapturedAt: null,
      waitingCount: 0,
      notPreparable: null,
    });
  });

  it("leaves held sales out of the figures and counts them apart", async () => {
    const repo = makeRepo({
      findUnlinkedCapturedPayments: vi.fn().mockResolvedValue(
        pending([
          { amount: "100.00", platformFee: "5.00" },
          { id: "held", sellerTerms: null },
        ]),
      ),
    });
    const preview = await serviceFor(repo).previewPending(ENTITY_ID);
    expect(preview).toMatchObject({
      pendingGross: "100.00",
      pendingNet: "95.00",
      paymentCount: 1,
      heldCount: 1,
    });
  });

  it("aggregates hammer / commission and VAT / net across the sales the run would pay", async () => {
    const repo = makeRepo({
      findUnlinkedCapturedPayments: vi.fn().mockResolvedValue(
        pending([
          { amount: "100.00", platformFee: "5.00" },
          { amount: "250.50", platformFee: "12.53" },
          { amount: "1000.00", platformFee: "50.00" },
        ]),
      ),
    });
    const svc = serviceFor(repo);
    const preview = await svc.previewPending(ENTITY_ID);
    expect(preview.pendingGross).toBe("1350.50");
    expect(preview.pendingPlatformFee).toBe("67.53");
    expect(preview.pendingNet).toBe("1282.97");
    expect(preview.paymentCount).toBe(3);
  });
});

describe("PayoutService.previewPending sale lines", () => {
  it("lists every sale with its own figures, held ones with their reason, and totals that are the lines added up", async () => {
    const repo = makeRepo({
      findUnlinkedCapturedPayments: vi.fn().mockResolvedValue(
        pending([
          { amount: "100.00", platformFee: "5.00" },
          { amount: "250.50", platformFee: "12.53" },
          { id: "held", sellerTerms: null },
        ]),
      ),
    });
    const saleLabels = {
      saleLabels: vi.fn().mockResolvedValue([
        {
          lotId: "lot-p1",
          lotNumber: 4,
          lotTitle: "Harbour at Dusk",
          agreement: {
            id: "agr-1",
            reference: "C-1042",
            submissionId: "sub-1",
            signedAt: new Date("2026-10-03T10:00:00Z"),
            source: "online",
          },
        },
      ]),
    };
    const svc = new PayoutService(
      repo,
      { runInTransaction: (fn) => fn({} as never) },
      mockDomainEventSink(vi.fn().mockResolvedValue(undefined)),
      undefined,
      () => repo,
      undefined,
      undefined,
      undefined,
      () => storedSellerTerms(),
      saleLabels,
      () => alwaysClearedSettings(),
    );
    const preview = await svc.previewPending(ENTITY_ID);
    const sales = preview.sales ?? [];
    expect(sales.map((sale) => sale.kind)).toEqual(["ready", "ready", "held"]);
    expect(sales[0]).toMatchObject({
      lotNumber: 4,
      lotTitle: "Harbour at Dusk",
      agreement: { reference: "C-1042" },
    });
    expect(sales[2]).toMatchObject({ kind: "held", reason: "legacy_invoice", lotNumber: null });
    const ready = sales.flatMap((sale) => (sale.kind === "ready" ? [sale] : []));
    expect(preview.totals).toEqual({
      hammerPence: ready.reduce((sum, sale) => sum + sale.hammerPence, 0),
      commissionPence: ready.reduce((sum, sale) => sum + sale.commissionPence, 0),
      commissionVatPence: ready.reduce((sum, sale) => sum + sale.commissionVatPence, 0),
      refundChargePence: 0,
      dealsNetPence: 0,
      netPence: ready.reduce((sum, sale) => sum + sale.netPence, 0),
    });
    // The pounds the run pays agree with the lines to the penny.
    expect(Math.round(Number(preview.pendingNet) * 100)).toBe(preview.totals?.netPence);
  });
});

describe("PayoutService.previewPending released deals", () => {
  it("shows the released deals the run would pay, from the run's own deal source, in the totals", async () => {
    const repo = makeRepo();
    const findUnsettledReleased = vi.fn().mockResolvedValue([
      {
        dealId: "deal-1",
        reference: "PS-0001",
        sellerLegalEntityId: ENTITY_ID,
        priceMinor: 100_000,
        sellerCommissionBps: 1000,
        costsMinor: 0,
        paymentMinor: 100_000,
        refundedMinor: 0,
        paidAt: new Date(),
        paidByBankReference: false,
      },
    ]);
    const dealPayouts = { findUnsettledReleased } as never;
    const preview = await previewPending(
      {
        repo,
        transactionRunner: { runInTransaction: (fn) => fn({} as never) },
        domainEventSink: undefined,
        payoutAdjustments: undefined,
        payoutRepoForTx: () => repo,
        payoutProcessorsForTx: () => ({ listProcessorUserIds: async () => [] }),
        problemNotifier: undefined,
        dealPayouts,
        dealPayoutsForTx: () => dealPayouts,
        sellerTermsForTx: () => storedSellerTerms(),
        clearingSettingsForTx: () => alwaysClearedSettings(),
        saleLabels: undefined,
      } as PayoutServiceDeps,
      ENTITY_ID,
    );
    expect(findUnsettledReleased).toHaveBeenCalledWith(ENTITY_ID);
    expect(preview.deals).toEqual([
      {
        dealId: "deal-1",
        reference: "PS-0001",
        pricePence: 100_000,
        commissionPence: 10_000,
        costsPence: 0,
        refundChargePence: 0,
        netPence: 90_000,
      },
    ]);
    expect(preview.totals).toMatchObject({ dealsNetPence: 90_000, netPence: 90_000 });
    expect(preview.pendingNet).toBe("900.00");
  });

  it("takes a deal's part refund into the totals, so private sales less refunds is the net", async () => {
    const repo = makeRepo();
    const findUnsettledReleased = vi.fn().mockResolvedValue([
      {
        dealId: "deal-1",
        reference: "PS-0001",
        sellerLegalEntityId: ENTITY_ID,
        priceMinor: 100_000,
        sellerCommissionBps: 1000,
        costsMinor: 0,
        paymentMinor: 100_000,
        refundedMinor: 10_000,
        paidAt: new Date(),
        paidByBankReference: false,
      },
    ]);
    const dealPayouts = { findUnsettledReleased } as never;
    const preview = await previewPending(
      {
        repo,
        transactionRunner: { runInTransaction: (fn) => fn({} as never) },
        domainEventSink: undefined,
        payoutAdjustments: undefined,
        payoutRepoForTx: () => repo,
        payoutProcessorsForTx: () => ({ listProcessorUserIds: async () => [] }),
        problemNotifier: undefined,
        dealPayouts,
        dealPayoutsForTx: () => dealPayouts,
        sellerTermsForTx: () => storedSellerTerms(),
        clearingSettingsForTx: () => alwaysClearedSettings(),
        saleLabels: undefined,
      } as PayoutServiceDeps,
      ENTITY_ID,
    );
    // A tenth of the payment back is a tenth of the £900 net.
    expect(preview.deals?.[0]).toMatchObject({ refundChargePence: 9_000, netPence: 81_000 });
    expect(preview.totals).toMatchObject({
      dealsNetPence: 90_000,
      refundChargePence: 9_000,
      netPence: 81_000,
    });
  });
});

describe("PayoutService.createSettlement", () => {
  it("returns no_pending_payments when nothing to settle", async () => {
    const svc = serviceFor(makeRepo());
    const r = await svc.createSettlement(ACTOR_ID, {
      legalEntityId: ENTITY_ID,
      periodEnd: new Date(),
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("no_pending_payments");
  });

  it("creates a payout with one sale-line per pending payment", async () => {
    const created = payout({
      id: "po-new",
      grossAmount: "350.00",
      platformFee: "17.50",
      netAmount: "332.50",
    });
    const insertedLines: PayoutLine[] = [];
    const insertLine = vi.fn(async (input) => {
      const line: PayoutLine = {
        id: `line-${insertedLines.length + 1}`,
        payoutId: input.payoutId,
        paymentId: input.paymentId ?? null,
        amount: input.amount,
        kind: input.kind,
        createdByUserId: input.createdByUserId ?? null,
        note: input.note ?? null,
        createdAt: new Date(),
      };
      insertedLines.push(line);
      return line;
    });

    const repo = makeRepo({
      findUnlinkedCapturedPayments: vi.fn().mockResolvedValue(
        pending([
          { id: "pay-a", amount: "100.00", platformFee: "5.00" },
          { id: "pay-b", amount: "250.00", platformFee: "12.50" },
        ]),
      ),
      create: vi.fn().mockResolvedValue(created),
      insertLine,
      tryInsertSaleLine: insertLine,
    });
    const svc = serviceFor(repo);
    const result = await svc.createSettlement(ACTOR_ID, {
      legalEntityId: ENTITY_ID,
      periodStart: new Date("2026-01-01"),
      periodEnd: new Date("2026-01-31"),
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.payout.id).toBe("po-new");
      expect(result.payout.lines).toHaveLength(2);
      expect(result.payout.lines.every((l) => l.kind === "sale")).toBe(true);
    }

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        legalEntityId: ENTITY_ID,
        grossAmount: "350.00",
        platformFee: "17.50",
        netAmount: "332.50",
        currency: "GBP",
      }),
    );
    expect(insertLine).toHaveBeenCalledTimes(2);
    expect(insertLine).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ paymentId: "pay-a", amount: "100.00", kind: "sale" }),
    );
  });

  it("pays each sale line from its snapshot: the line is the hammer and points at the terms", async () => {
    const insertLine = vi.fn(async (input) => ({
      id: "line-1",
      payoutId: input.payoutId,
      paymentId: input.paymentId ?? null,
      sellerTermsId: input.sellerTermsId ?? null,
      amount: input.amount,
      kind: input.kind,
      createdByUserId: input.createdByUserId ?? null,
      note: input.note ?? null,
      createdAt: new Date(),
    }));
    const repo = makeRepo({
      findUnlinkedCapturedPayments: vi
        .fn()
        .mockResolvedValue(pending([{ id: "pay-1", amount: "100.00", platformFee: "5.00" }])),
      create: vi.fn().mockResolvedValue(payout({ id: "po-1" })),
      tryInsertSaleLine: insertLine,
    });
    const result = await serviceFor(repo).createSettlement(ACTOR_ID, {
      legalEntityId: ENTITY_ID,
      periodStart: new Date("2026-01-01"),
      periodEnd: new Date("2026-01-31"),
    });
    expect(result.ok).toBe(true);
    expect(insertLine).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: "pay-1",
        amount: "100.00",
        sellerTermsId: "terms-pay-1",
      }),
    );
  });
});

describe("PayoutService.getById", () => {
  it("forbids cross-entity access (404 surface via permission error)", async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(payout({ legalEntityId: OTHER_ENTITY_ID })),
    });
    const svc = serviceFor(repo);
    await expect(svc.getById(ENTITY_ID, "po1")).rejects.toBeInstanceOf(PayoutPermissionError);
  });

  it("throws PayoutNotFoundError when missing", async () => {
    const svc = serviceFor(makeRepo());
    await expect(svc.getById(ENTITY_ID, "missing")).rejects.toBeInstanceOf(PayoutNotFoundError);
  });
});

const SALE_LINE: PayoutLine = {
  id: "sale1",
  payoutId: "po1",
  paymentId: "pay1",
  amount: "1000.00",
  kind: "sale",
  createdByUserId: null,
  note: null,
  createdAt: new Date(),
  payment: { amount: "1000.00", platformFee: "50.00" },
};

describe("PayoutService.addAdjustment", () => {
  it("rejects adjustments on terminal-state payouts", async () => {
    const repo = makeRepo({
      findByIdForUpdate: vi.fn().mockResolvedValue(payout({ status: "paid" })),
    });
    const svc = serviceFor(repo);
    await expect(
      svc.addAdjustment(ACTOR_ID, "po1", { amount: "10.00", note: "long enough note" }),
    ).rejects.toBeInstanceOf(PayoutStatusTransitionError);
  });

  it("refuses a payout whose transfer has started, read under its row lock", async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(payout({ status: "scheduled" })),
      findByIdForUpdate: vi.fn().mockResolvedValue(payout({ status: "in_transit" })),
    });
    const svc = serviceFor(repo);
    await expect(
      svc.addAdjustment(ACTOR_ID, "po1", { amount: "10.00", note: "long enough note" }),
    ).rejects.toBeInstanceOf(PayoutStatusTransitionError);
    expect(repo.insertLine).not.toHaveBeenCalled();
  });

  it("refuses a scheduled payout whose last transfer attempt has an unknown outcome", async () => {
    const unknown = payout({
      status: "scheduled",
      failureReason: "stripe_transfer_outcome_unknown: unknown - socket hang up",
    });
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(unknown),
      findByIdForUpdate: vi.fn().mockResolvedValue(unknown),
    });
    const svc = serviceFor(repo);
    await expect(
      svc.addAdjustment(ACTOR_ID, "po1", { amount: "10.00", note: "long enough note" }),
    ).rejects.toBeInstanceOf(PayoutStatusTransitionError);
    expect(repo.insertLine).not.toHaveBeenCalled();
  });

  it("appends a positive adjustment and recomputes totals", async () => {
    const before = payout({ grossAmount: "1000.00", platformFee: "50.00", netAmount: "950.00" });
    const newLine: PayoutLine = {
      id: "adj1",
      payoutId: before.id,
      paymentId: null,
      amount: "100.00",
      kind: "adjustment",
      createdByUserId: ACTOR_ID,
      note: "manual top-up",
      createdAt: new Date(),
    };
    const after = payout({
      grossAmount: "1100.00",
      platformFee: "50.00",
      netAmount: "1050.00",
    });
    const repo = makeRepo({
      findByIdForUpdate: vi.fn().mockResolvedValue(before),
      findById: vi.fn().mockResolvedValue(after),
      insertLine: vi.fn().mockResolvedValue(newLine),
      updateTotals: vi.fn().mockResolvedValue(after),
      listLines: vi.fn().mockResolvedValue([SALE_LINE, newLine]),
    });
    const svc = serviceFor(repo);
    const result = await svc.addAdjustment(ACTOR_ID, "po1", {
      amount: "100.00",
      note: "manual top-up",
    });
    expect(result.grossAmount).toBe("1100.00");
    expect(result.netAmount).toBe("1050.00");
    expect(result.lines).toHaveLength(2);
    expect(repo.updateTotals).toHaveBeenCalledWith("po1", {
      grossAmount: "1100.00",
      platformFee: "50.00",
      netAmount: "1050.00",
    });
  });

  it("appends a negative adjustment correctly", async () => {
    const before = payout({ grossAmount: "1000.00", platformFee: "50.00", netAmount: "950.00" });
    const after = payout({
      grossAmount: "950.00",
      platformFee: "50.00",
      netAmount: "900.00",
    });
    const repo = makeRepo({
      findByIdForUpdate: vi.fn().mockResolvedValue(before),
      insertLine: vi.fn().mockResolvedValue({} as PayoutLine),
      updateTotals: vi.fn().mockResolvedValue(after),
      listLines: vi.fn().mockResolvedValue([
        SALE_LINE,
        {
          ...SALE_LINE,
          id: "adj",
          paymentId: null,
          amount: "-50.00",
          kind: "adjustment",
          payment: null,
        },
      ]),
    });
    const svc = serviceFor(repo);
    await svc.addAdjustment(ACTOR_ID, "po1", {
      amount: "-50.00",
      note: "deduction reason",
    });
    expect(repo.updateTotals).toHaveBeenCalledWith("po1", {
      grossAmount: "950.00",
      platformFee: "50.00",
      netAmount: "900.00",
    });
  });
});

describe("PayoutService.markPaid", () => {
  it("refuses to mark a payout held for an unallocated dispute as paid", async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(payout({ status: "scheduled" })),
      hasLineInUnallocatedDispute: vi.fn().mockResolvedValue(true),
    });
    const svc = serviceFor(repo);
    await expect(
      svc.markPaid("admin-1", "po1", { stripeTransferId: "tr_1", reason: "Matched" }),
    ).rejects.toMatchObject({ code: "payout_held_for_dispute" });
    expect(repo.updateStatusIfCurrent).not.toHaveBeenCalled();
  });

  it("rejects markPaid when already paid", async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(payout({ status: "paid" })),
    });
    const svc = serviceFor(repo);
    await expect(
      svc.markPaid(ACTOR_ID, "po1", {
        stripeTransferId: "tr_1",
        reason: "Matched to the Stripe dashboard",
      }),
    ).rejects.toMatchObject({ code: "payout_already_paid" });
  });

  it("rejects markPaid on reversed/failed", async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(payout({ status: "reversed" })),
    });
    const svc = serviceFor(repo);
    await expect(
      svc.markPaid(ACTOR_ID, "po1", {
        stripeTransferId: "tr_1",
        reason: "Matched to the Stripe dashboard",
      }),
    ).rejects.toMatchObject({ code: "cannot_pay_payout_in_state" });
  });

  it("transitions to paid with the supplied transfer id and a processedAt", async () => {
    const before = payout({ status: "scheduled" });
    const updated = payout({
      status: "paid",
      stripeTransferId: "tr_test_1",
      processedAt: new Date(),
    });
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(before),
      updateStatusIfCurrent: vi.fn().mockResolvedValue(updated),
    });
    const svc = serviceFor(repo);
    const result = await svc.markPaid(ACTOR_ID, "po1", {
      stripeTransferId: "tr_test_1",
      reason: "Matched to the Stripe dashboard",
    });
    expect(result.status).toBe("paid");
    expect(repo.updateStatusIfCurrent).toHaveBeenCalledWith(
      "po1",
      "scheduled",
      expect.objectContaining({
        status: "paid",
        stripeTransferId: "tr_test_1",
        failureReason: null,
      }),
    );
  });
});

describe("PayoutService.reconcileStripeTransfer", () => {
  it("returns null when Stripe metadata / transfer id cannot match a payout", async () => {
    const repo = makeRepo({
      findByStripeTransferId: vi.fn().mockResolvedValue(null),
    });
    const svc = serviceFor(repo);
    await expect(
      svc.reconcileStripeTransfer({
        stripeTransferId: "tr_missing",
        status: "paid",
      }),
    ).resolves.toBeNull();
  });

  it("uses payout metadata when present and marks transfer as paid (transfers complete synchronously)", async () => {
    const before = payout({ stripeTransferId: null, status: "scheduled" });
    const after = payout({ stripeTransferId: "tr_1", status: "paid" });
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(before),
      findByIdForUpdate: vi.fn().mockResolvedValue(before),
      reconcileStripeTransfer: vi.fn().mockResolvedValue(after),
    });
    const svc = serviceFor(repo);
    const result = await svc.reconcileStripeTransfer({
      stripeTransferId: "tr_1",
      payoutId: "po1",
      status: "paid",
      stripeFee: "2.10",
    });

    expect(result?.status).toBe("paid");
    expect(repo.findById).toHaveBeenCalledWith("po1");
    expect(repo.reconcileStripeTransfer).toHaveBeenCalledWith(
      "po1",
      expect.objectContaining({
        stripeTransferId: "tr_1",
        status: "paid",
        stripeFee: "2.10",
        failureReason: null,
      }),
    );
  });

  it("looks up by transfer id when payoutId not provided", async () => {
    const occurredAt = new Date("2026-05-01T10:00:00Z");
    const before = payout({ stripeTransferId: "tr_paid", status: "in_transit" });
    const after = payout({ stripeTransferId: "tr_paid", status: "paid", processedAt: occurredAt });
    const repo = makeRepo({
      findByStripeTransferId: vi.fn().mockResolvedValue(before),
      findByIdForUpdate: vi.fn().mockResolvedValue(before),
      reconcileStripeTransfer: vi.fn().mockResolvedValue(after),
    });
    const svc = serviceFor(repo);
    const result = await svc.reconcileStripeTransfer({
      stripeTransferId: "tr_paid",
      status: "paid",
      occurredAt,
    });

    expect(result?.status).toBe("paid");
    expect(repo.reconcileStripeTransfer).toHaveBeenCalledWith(
      "po1",
      expect.objectContaining({
        status: "paid",
        processedAt: occurredAt,
        failureReason: null,
      }),
    );
  });

  it("inserts negative payout line and emits payout.transfer_reversed event on reversal", async () => {
    const before = payout({ stripeTransferId: "tr_1", status: "paid" });
    const after = payout({ stripeTransferId: "tr_1", status: "reversed" });
    const insertLine = vi.fn().mockResolvedValue({
      id: "line-rev",
      payoutId: "po1",
      paymentId: null,
      amount: "-950.00",
      kind: "reversal",
      createdByUserId: null,
      note: "Transfer reversed: tr_1",
      createdAt: new Date(),
    });
    const repo = makeRepo({
      findByStripeTransferId: vi.fn().mockResolvedValue(before),
      findByIdForUpdate: vi.fn().mockResolvedValue(before),
      reconcileStripeTransfer: vi.fn().mockResolvedValue(after),
      insertLine,
    });
    const publish = vi.fn().mockResolvedValue(undefined);
    const svc = serviceFor(repo, publish);

    const result = await svc.reconcileStripeTransfer({
      stripeTransferId: "tr_1",
      status: "reversed",
      stripeEventId: "evt_rev_123",
      reversedAmountCents: 95000,
    });

    expect(result?.status).toBe("reversed");
    expect(insertLine).toHaveBeenCalledWith(
      expect.objectContaining({ amount: "-950.00", sourceEventId: "evt_rev_123" }),
    );
    expect(publish).toHaveBeenCalledTimes(1);
    const publishCall = publish.mock.calls[0]?.[0];
    expect(publishCall.eventType).toBe("payout.transfer_reversed");
    expect(publishCall.aggregateId).toBe("po1");
    expect(publishCall.payload.reversedAmountCents).toBe(95000);
    expect(publishCall.payload.stripeEventId).toBe("evt_rev_123");
  });

  it("does not mark a reversed payout paid again on a late transfer event", async () => {
    const reversed = payout({ stripeTransferId: "tr_1", status: "reversed" });
    const publish = vi.fn().mockResolvedValue(undefined);
    const repo = makeRepo({
      findByStripeTransferId: vi.fn().mockResolvedValue(reversed),
      findByIdForUpdate: vi.fn().mockResolvedValue(reversed),
    });
    const result = await serviceFor(repo, publish).reconcileStripeTransfer({
      stripeTransferId: "tr_1",
      status: "paid",
    });
    expect(result?.status).toBe("reversed");
    expect(repo.reconcileStripeTransfer).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it("emits payout.paid only for the event that moves the payout to paid", async () => {
    // Two Stripe events for one payout arrive together; the row lock makes the second
    // one see the status written by the first.
    let status: Payout["status"] = "scheduled";
    const repo = makeRepo({
      findByStripeTransferId: vi.fn().mockResolvedValue(payout({ stripeTransferId: "tr_1" })),
      findByIdForUpdate: vi.fn(async () => payout({ stripeTransferId: "tr_1", status })),
      reconcileStripeTransfer: vi.fn(async () => {
        status = "paid";
        return payout({ stripeTransferId: "tr_1", status });
      }),
    });
    const publish = vi.fn().mockResolvedValue(undefined);
    const svc = serviceFor(repo, publish);
    await svc.reconcileStripeTransfer({ stripeTransferId: "tr_1", status: "paid" });
    await svc.reconcileStripeTransfer({ stripeTransferId: "tr_1", status: "paid" });
    const paidEvents = publish.mock.calls.filter((c) => c[0].eventType === "payout.paid");
    expect(paidEvents).toHaveLength(1);
  });
});

describe("PayoutService.runBulkSettlement", () => {
  it("runs settlement once per eligible legal entity", async () => {
    const e1 = "00000000-0000-4000-8000-000000000001";
    const e2 = "00000000-0000-4000-8000-000000000002";
    const create = vi.fn().mockImplementation(async (input: { legalEntityId: string }) =>
      payout({
        id: `po-${input.legalEntityId.slice(0, 8)}`,
        legalEntityId: input.legalEntityId,
      }),
    );
    const insertLine = vi.fn().mockImplementation(async (input: { payoutId: string }) => ({
      id: `line-${input.payoutId}`,
      payoutId: input.payoutId,
      paymentId: "pay-1",
      amount: "10.00",
      kind: "sale" as const,
      createdByUserId: null,
      note: null,
      createdAt: new Date(),
    }));
    const repo = makeRepo({
      listLegalEntityIdsWithUnlinkedCapturedPayments: vi.fn().mockResolvedValue([e1, e2]),
      findUnlinkedCapturedPayments: vi
        .fn()
        .mockImplementation(async (id: string) =>
          id === e1 || id === e2
            ? pending([{ id: "p1", amount: "10.00", platformFee: "0.50" }])
            : [],
        ),
      create,
      insertLine,
    });
    const svc = serviceFor(repo);
    const result = await svc.runBulkSettlement(null);
    expect(result.eligibleEntityCount).toBe(2);
    expect(result.createdCount).toBe(2);
    expect(result.items).toHaveLength(2);
    expect(result.items.every((i) => i.outcome === "created")).toBe(true);
    expect(create).toHaveBeenCalledTimes(2);
  });
});

describe("PayoutService.runBulkSettlementWithTransfers", () => {
  function entityId(i: number) {
    return `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
  }

  it("continues after Stripe failure on one entity and completes the rest", async () => {
    const entities = Array.from({ length: 10 }, (_, idx) => entityId(idx + 1));
    let transferCalls = 0;
    const initiateTransfer = vi.fn(async (): Promise<InitiateTransferResult> => {
      transferCalls++;
      if (transferCalls === 5) {
        return {
          ok: false,
          reason: "stripe_error",
          stripeErrorCode: "x",
          stripeErrorMessage: "nope",
        };
      }
      return { ok: true, stripeTransferId: `tr_${transferCalls}` };
    });
    const create = vi.fn().mockImplementation(async (input: { legalEntityId: string }) =>
      payout({
        id: `po-${input.legalEntityId.replace(/-/g, "").slice(-8)}`,
        legalEntityId: input.legalEntityId,
      }),
    );
    const insertLine = vi.fn().mockImplementation(async (input: { payoutId: string }) => ({
      id: `line-${input.payoutId}`,
      payoutId: input.payoutId,
      paymentId: "pay-1",
      amount: "10.00",
      kind: "sale" as const,
      createdByUserId: null,
      note: null,
      createdAt: new Date(),
    }));
    const repo = makeRepo({
      listLegalEntityIdsWithUnlinkedCapturedPayments: vi.fn().mockResolvedValue(entities),
      listScheduledPayoutsAwaitingTransfer: vi.fn().mockResolvedValue([]),
      listScheduledPayoutsWithNegativeNet: vi.fn().mockResolvedValue([]),
      findUnlinkedCapturedPayments: vi
        .fn()
        .mockImplementation(async (id: string) =>
          entities.includes(id)
            ? pending([{ id: "p1", amount: "10.00", platformFee: "0.50" }])
            : [],
        ),
      create,
      insertLine,
    });
    const svc = serviceFor(repo);
    const r = await svc.runBulkSettlementWithTransfers(null, { initiateTransfer });
    expect(r.settlement.createdCount).toBe(10);
    expect(initiateTransfer).toHaveBeenCalledTimes(10);
    expect(r.transfers.items.filter((i) => i.outcome === "transfer_failed")).toHaveLength(1);
    expect(r.transfers.items.filter((i) => i.outcome === "transfer_initiated")).toHaveLength(9);
    expect(r.transfers.summary.byOutcome.transfer_failed).toBe(1);
    expect(r.transfers.summary.byOutcome.transfer_initiated).toBe(9);
  });

  it("skips transfer when settlement creation throws; other entities still process", async () => {
    const e1 = entityId(1);
    const e2 = entityId(2);
    const e3 = entityId(3);
    const e4 = entityId(4);
    const create = vi.fn().mockImplementation(async (input: { legalEntityId: string }) => {
      if (input.legalEntityId === e3) {
        throw new Error("db connection reset");
      }
      return payout({
        id: `po-${input.legalEntityId.slice(-2)}`,
        legalEntityId: input.legalEntityId,
      });
    });
    const insertLine = vi.fn().mockImplementation(async (input: { payoutId: string }) => ({
      id: `line-${input.payoutId}`,
      payoutId: input.payoutId,
      paymentId: "pay-1",
      amount: "10.00",
      kind: "sale" as const,
      createdByUserId: null,
      note: null,
      createdAt: new Date(),
    }));
    const initiateTransfer = vi.fn().mockResolvedValue({ ok: true, stripeTransferId: "tr_ok" });
    const repo = makeRepo({
      listLegalEntityIdsWithUnlinkedCapturedPayments: vi.fn().mockResolvedValue([e1, e2, e3, e4]),
      listScheduledPayoutsAwaitingTransfer: vi.fn().mockResolvedValue([]),
      listScheduledPayoutsWithNegativeNet: vi.fn().mockResolvedValue([]),
      findUnlinkedCapturedPayments: vi
        .fn()
        .mockResolvedValue(pending([{ id: "p1", amount: "10.00", platformFee: "0.50" }])),
      create,
      insertLine,
    });
    const svc = serviceFor(repo);
    const r = await svc.runBulkSettlementWithTransfers(null, { initiateTransfer });
    expect(initiateTransfer).toHaveBeenCalledTimes(3);
    expect(r.settlement.items.filter((i) => i.outcome === "error")).toHaveLength(1);
    expect(r.transfers.items.filter((i) => i.outcome === "settlement_db_error")).toHaveLength(1);
  });

  it("second cron run retries initiateTransfer for a scheduled payout left after failure", async () => {
    const e5 = entityId(5);
    const po5 = payout({ id: "po-resume-5", legalEntityId: e5, status: "scheduled" });
    const listUnlinked = vi.fn().mockResolvedValueOnce([e5]).mockResolvedValueOnce([]);
    const listResume = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([po5]);
    let transferRound = 0;
    const initiateTransfer = vi.fn(async (payoutId: string): Promise<InitiateTransferResult> => {
      if (payoutId !== "po-resume-5") {
        return { ok: true, stripeTransferId: "tr_other" };
      }
      transferRound++;
      if (transferRound === 1) {
        return {
          ok: false,
          reason: "stripe_error",
          stripeErrorCode: "x",
          stripeErrorMessage: "retry",
        };
      }
      return { ok: true, stripeTransferId: "tr_final" };
    });
    const create = vi
      .fn()
      .mockImplementation(async (input: { legalEntityId: string }) =>
        payout({ id: "po-resume-5", legalEntityId: input.legalEntityId }),
      );
    const insertLine = vi.fn().mockImplementation(async (input: { payoutId: string }) => ({
      id: `line-${input.payoutId}`,
      payoutId: input.payoutId,
      paymentId: "pay-1",
      amount: "10.00",
      kind: "sale" as const,
      createdByUserId: null,
      note: null,
      createdAt: new Date(),
    }));
    const repo = makeRepo({
      listLegalEntityIdsWithUnlinkedCapturedPayments: listUnlinked,
      listScheduledPayoutsAwaitingTransfer: listResume,
      listScheduledPayoutsWithNegativeNet: vi.fn().mockResolvedValue([]),
      findUnlinkedCapturedPayments: vi
        .fn()
        .mockResolvedValue(pending([{ id: "p1", amount: "10.00", platformFee: "0.50" }])),
      create,
      insertLine,
    });
    const svc = serviceFor(repo);
    await svc.runBulkSettlementWithTransfers(null, { initiateTransfer });
    await svc.runBulkSettlementWithTransfers(null, { initiateTransfer });
    expect(initiateTransfer.mock.calls.filter((c) => c[0] === "po-resume-5")).toHaveLength(2);
  });
});
