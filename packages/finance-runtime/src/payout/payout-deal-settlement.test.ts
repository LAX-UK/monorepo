import { payoutTotals } from "@auction/domain";
import type { IPrivateSaleDealPayoutStore } from "@auction/persistence/interfaces";
import type { PayoutLine, PrivateSalePayoutDeal } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import {
  makeSettlementRepo,
  payoutRow,
  pending,
  storedSellerTerms,
} from "./payout-bulk-settlement-parity.helpers.js";
import { alwaysClearedSettings, resolvedRun } from "./payout-clearing-fixtures.js";
import { listSettlementEntityIds } from "./payout-helpers.js";
import { createSettlementCore } from "./payout-settlement.js";
import { previewSettlement } from "./settlement-preview.js";

const DEAL: PrivateSalePayoutDeal = {
  dealId: "deal-1",
  reference: "PS-0001",
  sellerLegalEntityId: "e1",
  priceMinor: 4_800_000,
  sellerCommissionBps: 1500,
  costsMinor: 25_000,
  paymentMinor: 4_800_000,
  refundedMinor: 0,
  paidAt: new Date(),
  paidByBankReference: false,
};
const input = resolvedRun({
  legalEntityId: "e1",
  periodStart: new Date(0),
  periodEnd: new Date(),
});

function dealStore(
  deals: PrivateSalePayoutDeal[],
  overrides: Partial<IPrivateSaleDealPayoutStore> = {},
): IPrivateSaleDealPayoutStore {
  return {
    findUnsettledReleased: async () => deals,
    listSellerLegalEntityIdsWithUnsettledReleased: async () =>
      deals.map((d) => d.sellerLegalEntityId),
    hasPayoutLine: async () => false,
    listReleasedWithPaidPayout: async () => [],
    insertRefundLine: vi.fn(
      async ({ payoutId, amount, note }): Promise<PayoutLine> => ({
        id: "refund-line",
        payoutId,
        paymentId: null,
        privateSaleDealId: null,
        amount,
        kind: "refund",
        createdByUserId: null,
        note,
        createdAt: new Date(),
      }),
    ),
    insertSaleLine: vi.fn(
      async ({ payoutId, dealId, amount }): Promise<PayoutLine> => ({
        id: `line-${dealId}`,
        payoutId,
        paymentId: null,
        privateSaleDealId: dealId,
        amount,
        kind: "sale",
        createdByUserId: null,
        note: null,
        createdAt: new Date(),
      }),
    ),
    ...overrides,
  };
}

describe("settling a released private sale deal", () => {
  it("pays the price less commission and agreed costs", async () => {
    const create = vi.fn(async (i) => payoutRow({ ...i }));
    const repo = makeSettlementRepo({ create });
    const result = await createSettlementCore(repo, input, dealStore([DEAL]), storedSellerTerms());
    expect(result.ok).toBe(true);
    // £48,000.00 gross, £7,450.00 taken (15% commission and £250.00 costs), £40,550.00 net.
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        grossAmount: "48000.00",
        platformFee: "7450.00",
        netAmount: "40550.00",
      }),
    );
    expect(result.ok && result.queuedDeals).toEqual([
      { dealId: "deal-1", reference: "PS-0001", netToSellerMinor: 4_055_000 },
    ]);
  });

  it("totals equal payoutTotals of the lines, lots and deals together", async () => {
    const create = vi.fn(async (i) => payoutRow({ ...i }));
    const repo = makeSettlementRepo({
      create,
      findUnlinkedCapturedPayments: async () =>
        pending([{ id: "p1", amount: "6000.00", platformFee: "1200.00" }]),
    });
    await createSettlementCore(repo, input, dealStore([DEAL]), storedSellerTerms());
    const expected = payoutTotals(
      [
        {
          kind: "sale",
          amount: "6000.00",
          payment: { amount: "6000.00", platformFee: "1200.00" },
        },
        {
          kind: "sale",
          amount: "48000.00",
          payment: { amount: "48000.00", platformFee: "7450.00" },
        },
      ],
      "0.00",
    );
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ grossAmount: expected.gross, netAmount: expected.net }),
    );
    expect(expected.net).toBe("45350.00");
  });

  it("holds back a deal that is not released and paid: nothing pending", async () => {
    const repo = makeSettlementRepo();
    expect(await createSettlementCore(repo, input, dealStore([]), storedSellerTerms())).toEqual({
      ok: false,
      reason: "no_pending_payments",
      heldSales: [],
    });
  });

  it("settles a deal once: a line already on another payout drops out and totals follow", async () => {
    const updateTotals = vi.fn(async () => payoutRow());
    const repo = makeSettlementRepo({
      updateTotals,
      findUnlinkedCapturedPayments: async () =>
        pending([{ id: "p1", amount: "100.00", platformFee: "10.00" }]),
    });
    const store = dealStore([DEAL], { insertSaleLine: vi.fn(async () => null) });
    const result = await createSettlementCore(repo, input, store, storedSellerTerms());
    expect(result.ok && result.queuedDeals).toEqual([]);
    expect(updateTotals).toHaveBeenCalledWith(
      "po1",
      expect.objectContaining({ grossAmount: "100.00", netAmount: "90.00" }),
    );
  });

  it("never queues a deal without a commission", async () => {
    const repo = makeSettlementRepo();
    const store = dealStore([{ ...DEAL, sellerCommissionBps: null as unknown as number }]);
    // The store never returns such a deal; the run still refuses to price one from a guess.
    await expect(createSettlementCore(repo, input, store, storedSellerTerms())).rejects.toThrow(
      "no_settlement_lines_inserted",
    );
  });

  describe("a deal the buyer had part of their money back for before the payout", () => {
    // £48,000 paid, a tenth (£4,800) back: the seller's net of £40,550 falls by a tenth, £4,055.
    const REFUNDED: PrivateSalePayoutDeal = { ...DEAL, refundedMinor: 480_000 };

    it("charges the seller their share of the refund on a refund line beside the sale line", async () => {
      const create = vi.fn(async (i) => payoutRow({ ...i }));
      const repo = makeSettlementRepo({ create });
      const store = dealStore([REFUNDED]);
      const result = await createSettlementCore(repo, input, store, storedSellerTerms());
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          grossAmount: "43945.00",
          platformFee: "7450.00",
          netAmount: "36495.00",
        }),
      );
      expect(store.insertSaleLine).toHaveBeenCalledWith(
        expect.objectContaining({ dealId: "deal-1", amount: "48000.00" }),
      );
      expect(store.insertRefundLine).toHaveBeenCalledWith({
        payoutId: "po1",
        dealId: "deal-1",
        amount: "-4055.00",
        buyerRefundMinor: 480_000,
        note: "Part refund to the buyer before this payout: PS-0001",
      });
      expect(result.ok && result.queuedDeals).toEqual([
        { dealId: "deal-1", reference: "PS-0001", netToSellerMinor: 3_649_500 },
      ]);
    });

    it("shares the refund pro rata to the whole payment, buyer's fee included", async () => {
      const store = dealStore([{ ...REFUNDED, paymentMinor: 5_040_000, refundedMinor: 504_000 }]);
      await createSettlementCore(makeSettlementRepo(), input, store, storedSellerTerms());
      expect(store.insertRefundLine).toHaveBeenCalledWith(
        expect.objectContaining({ amount: "-4055.00", buyerRefundMinor: 504_000 }),
      );
    });

    it("holds the deals' payment rows while the run reads them, and the preview does not", async () => {
      const lockedStore = dealStore([REFUNDED]);
      const findUnsettled = vi.fn(lockedStore.findUnsettledReleased);
      await createSettlementCore(
        makeSettlementRepo(),
        input,
        { ...lockedStore, findUnsettledReleased: findUnsettled },
        storedSellerTerms(),
      );
      expect(findUnsettled).toHaveBeenCalledWith("e1", { lockPayments: true });
      const previewStore = vi.fn(lockedStore.findUnsettledReleased);
      await previewSettlement(makeSettlementRepo(), storedSellerTerms(), "e1", {
        findUnsettledReleased: previewStore,
      });
      expect(previewStore).toHaveBeenCalledWith("e1");
    });

    it("writes no refund line for a deal nothing was refunded on", async () => {
      const store = dealStore([DEAL]);
      await createSettlementCore(makeSettlementRepo(), input, store, storedSellerTerms());
      expect(store.insertRefundLine).not.toHaveBeenCalled();
    });

    it("writes the refund line only with the sale line, so a second run adds nothing", async () => {
      const updateTotals = vi.fn(async () => payoutRow());
      const repo = makeSettlementRepo({
        updateTotals,
        findUnlinkedCapturedPayments: async () =>
          pending([{ id: "p1", amount: "100.00", platformFee: "10.00" }]),
      });
      const store = dealStore([REFUNDED], { insertSaleLine: vi.fn(async () => null) });
      const result = await createSettlementCore(repo, input, store, storedSellerTerms());
      expect(store.insertRefundLine).not.toHaveBeenCalled();
      expect(result.ok && result.queuedDeals).toEqual([]);
      // The totals are the lines that were written: the lot sale alone.
      expect(updateTotals).toHaveBeenCalledWith(
        "po1",
        expect.objectContaining({ grossAmount: "100.00", netAmount: "90.00" }),
      );
    });

    it("is the same figure the preview shows, so a confirmed run still matches", async () => {
      const preview = await previewSettlement(
        makeSettlementRepo(),
        storedSellerTerms(),
        "e1",
        dealStore([REFUNDED]),
      );
      expect(preview.deals).toEqual([
        {
          dealId: "deal-1",
          reference: "PS-0001",
          pricePence: 4_800_000,
          commissionPence: 720_000,
          costsPence: 25_000,
          refundChargePence: 405_500,
          netPence: 3_649_500,
        },
      ]);
      expect(preview.pendingNet).toBe("36495.00");
    });
  });

  it("lists sellers with lot payments and with released deals, once each", async () => {
    const repo = makeSettlementRepo({
      listLegalEntityIdsWithUnlinkedCapturedPayments: async () => ["e1", "e2"],
    });
    const ids = await listSettlementEntityIds({
      repo,
      transactionRunner: null,
      domainEventSink: null,
      payoutAdjustments: undefined,
      payoutRepoForTx: () => repo,
      sellerTermsForTx: () => storedSellerTerms(),
      clearingSettingsForTx: () => alwaysClearedSettings(),
      dealPayouts: dealStore([DEAL, { ...DEAL, dealId: "deal-2", sellerLegalEntityId: "e3" }]),
    });
    expect(ids.sort()).toEqual(["e1", "e2", "e3"]);
  });
});
