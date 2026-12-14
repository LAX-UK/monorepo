import { beforeEach, describe, expect, it, vi } from "vitest";
import { inlinePayoutTransactions } from "./connect-transfer-initiation.test-util.js";

const createConnectTransfer = vi.fn();
vi.mock("@auction/stripe-connect", () => ({
  createConnectTransfer,
  connectTransferBlockMessage: vi.fn(),
  decideConnectTransfer: vi.fn().mockResolvedValue({ kind: "create" }),
}));

const { ConnectTransferInitiationService, PAID_OUTSIDE_STRIPE_REASON } = await import(
  "./connect-transfer-initiation.service.js"
);

const silentLog = { warn: () => {}, error: () => {}, info: () => {} };

function setup(paidOutsideStripe: boolean) {
  const payout = {
    id: "payout-1",
    status: "scheduled",
    legalEntityId: "entity-1",
    netAmount: "480.00",
    currency: "GBP",
    processedAt: null,
  };
  const payoutRepository = {
    findById: vi.fn().mockResolvedValue(payout),
    updateStatusIfCurrent: vi.fn().mockResolvedValue({ ...payout, status: "in_transit" }),
    listLines: vi.fn().mockResolvedValue([]),
    hasLinePaidOutsideStripe: vi.fn().mockResolvedValue(paidOutsideStripe),
    hasLineTransfers: async () => false,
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

describe("a payout with a line the buyer paid outside Stripe", () => {
  beforeEach(() => {
    createConnectTransfer.mockReset().mockResolvedValue({ id: "tr_new" });
  });

  it("is refused with no Stripe transfer, and keeps its status with a staff-readable reason", async () => {
    const { service, payoutRepository } = setup(true);

    const result = await service.initiateTransfer("payout-1");

    expect(result).toEqual({ ok: false, reason: "paid_outside_stripe" });
    expect(createConnectTransfer).not.toHaveBeenCalled();
    expect(payoutRepository.updateStatusIfCurrent).toHaveBeenCalledWith(
      "payout-1",
      "scheduled",
      expect.objectContaining({ status: "scheduled", failureReason: PAID_OUTSIDE_STRIPE_REASON }),
    );
    expect(PAID_OUTSIDE_STRIPE_REASON).toBe(
      "Buyer paid outside Stripe — pay this seller by bank transfer",
    );
  });

  it("leaves an ordinary payout's transfer unchanged", async () => {
    const { service } = setup(false);

    const result = await service.initiateTransfer("payout-1");

    expect(result).toEqual({ ok: true, stripeTransferId: "tr_new" });
    expect(createConnectTransfer).toHaveBeenCalledTimes(1);
  });
});
