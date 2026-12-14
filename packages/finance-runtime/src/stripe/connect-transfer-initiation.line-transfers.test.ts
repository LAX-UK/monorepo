import { beforeEach, describe, expect, it, vi } from "vitest";
import { inlinePayoutTransactions } from "./connect-transfer-initiation.test-util.js";

const createConnectTransfer = vi.fn();
vi.mock("@auction/stripe-connect", () => ({
  createConnectTransfer,
  connectTransferBlockMessage: vi.fn(),
  decideConnectTransfer: vi.fn().mockResolvedValue({ kind: "create" }),
}));

const { ConnectTransferInitiationService } = await import(
  "./connect-transfer-initiation.service.js"
);

const silentLog = { warn: () => {}, error: () => {}, info: () => {} };

function setup(status: "scheduled" | "failed", hasLineTransfers: boolean) {
  const payout = {
    id: "payout-1",
    status,
    legalEntityId: "entity-1",
    netAmount: "480.00",
    currency: "GBP",
    processedAt: new Date("2026-12-01T10:00:00Z"),
  };
  const payoutRepository = {
    findById: vi.fn().mockResolvedValue(payout),
    findByIdForUpdate: vi.fn().mockResolvedValue(payout),
    updateStatusIfCurrent: vi.fn().mockResolvedValue({ ...payout, status: "in_transit" }),
    listLines: vi.fn().mockResolvedValue([]),
    hasLinePaidOutsideStripe: vi.fn().mockResolvedValue(false),
    hasLineTransfers: vi.fn().mockResolvedValue(hasLineTransfers),
    hasLineInUnallocatedDispute: vi.fn().mockResolvedValue(false),
  };
  const service = new ConnectTransferInitiationService(
    silentLog as never,
    {
      findLegalEntityById: vi.fn().mockResolvedValue({ stripeConnectAccountId: "acct_1" }),
      findStripeChargeIdByPaymentId: vi.fn(),
    } as never,
    { get: () => ({}) } as never,
    { syncAccountFromStripe: vi.fn().mockResolvedValue({ ready: true }) } as never,
    payoutRepository as never,
    undefined,
    undefined,
    inlinePayoutTransactions(),
  );
  return { service, payoutRepository };
}

describe("the single-transfer path and a payout paid one transfer per sale", () => {
  beforeEach(() => {
    createConnectTransfer.mockReset().mockResolvedValue({ id: "tr_new" });
  });

  it.each([
    ["a scheduled payout", "scheduled", {}],
    ["a failed payout being retried", "failed", { retryFailed: true }],
  ] as const)(
    "refuses %s that has per-line transfers, sending nothing",
    async (_name, status, opts) => {
      const { service, payoutRepository } = setup(status, true);

      const result = await service.initiateTransfer("payout-1", opts);

      expect(result).toEqual({ ok: false, reason: "payout_has_line_transfers" });
      expect(createConnectTransfer).not.toHaveBeenCalled();
      expect(payoutRepository.updateStatusIfCurrent).not.toHaveBeenCalled();
    },
  );

  it("still sends a payout that has none", async () => {
    const { service } = setup("scheduled", false);
    await expect(service.initiateTransfer("payout-1")).resolves.toEqual({
      ok: true,
      stripeTransferId: "tr_new",
    });
  });
});
