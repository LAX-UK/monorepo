import { beforeEach, describe, expect, it, vi } from "vitest";
import { inlinePayoutTransactions } from "./connect-transfer-initiation.test-util.js";

const createConnectTransfer = vi.fn();
const syncAccountFromStripe = vi.fn();
vi.mock("@auction/stripe-connect", () => ({
  createConnectTransfer,
  connectTransferBlockMessage: vi.fn(),
  decideConnectTransfer: vi.fn().mockResolvedValue({ kind: "create" }),
}));

const { ConnectTransferInitiationService } = await import(
  "./connect-transfer-initiation.service.js"
);

const silentLog = { warn: () => {}, error: () => {}, info: () => {} };

function setup(netAmount: string) {
  const payout = {
    id: "payout-1",
    status: "scheduled",
    legalEntityId: "entity-1",
    netAmount,
    currency: "GBP",
    processedAt: null,
  };
  const payoutRepository = {
    findById: vi.fn().mockResolvedValue(payout),
    findByIdForUpdate: vi.fn().mockResolvedValue(payout),
    updateStatusIfCurrent: vi.fn().mockResolvedValue({ ...payout, status: "in_transit" }),
    listLines: vi.fn().mockResolvedValue([]),
    hasLinePaidOutsideStripe: vi.fn().mockResolvedValue(false),
    hasLineTransfers: async () => false,
    hasLineInUnallocatedDispute: vi.fn().mockResolvedValue(false),
  };
  const service = new ConnectTransferInitiationService(
    silentLog as never,
    {
      findLegalEntityById: vi.fn().mockResolvedValue({ stripeConnectAccountId: "acct_1" }),
      findStripeChargeIdByPaymentId: vi.fn(),
    } as never,
    { get: () => ({}) } as never,
    { syncAccountFromStripe } as never,
    payoutRepository as never,
    undefined,
    undefined,
    inlinePayoutTransactions(),
  );
  return { service, payoutRepository };
}

describe("a transfer pinned to the amount a person confirmed", () => {
  beforeEach(() => {
    createConnectTransfer.mockReset().mockResolvedValue({ id: "tr_new" });
    syncAccountFromStripe.mockReset().mockResolvedValue({ ready: true });
  });

  it("sends when the payout still owes the confirmed amount", async () => {
    const { service } = setup("480.00");

    const result = await service.initiateTransfer("payout-1", { expectedNetAmount: "480.00" });

    expect(result).toEqual({ ok: true, stripeTransferId: "tr_new" });
    expect(createConnectTransfer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ amountMinor: 48_000 }),
    );
  });

  it("is refused before Stripe is asked anything when the net has moved", async () => {
    const { service, payoutRepository } = setup("730.00");

    const result = await service.initiateTransfer("payout-1", { expectedNetAmount: "480.00" });

    expect(result).toEqual({ ok: false, reason: "payout_changed" });
    expect(syncAccountFromStripe).not.toHaveBeenCalled();
    expect(createConnectTransfer).not.toHaveBeenCalled();
    expect(payoutRepository.updateStatusIfCurrent).not.toHaveBeenCalled();
  });

  it("is refused under the lock when the net moves after it was read", async () => {
    const { service, payoutRepository } = setup("480.00");
    payoutRepository.findByIdForUpdate.mockResolvedValue({
      id: "payout-1",
      status: "scheduled",
      legalEntityId: "entity-1",
      netAmount: "730.00",
      currency: "GBP",
      processedAt: null,
    });

    const result = await service.initiateTransfer("payout-1", { expectedNetAmount: "480.00" });

    expect(result).toEqual({ ok: false, reason: "payout_changed" });
    expect(createConnectTransfer).not.toHaveBeenCalled();
  });
});
