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

function setup(options: {
  lines?: unknown[];
  chargeId?: string | null;
  chargeCurrency?: string;
  retrieveFails?: boolean;
}) {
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
    listLines: vi.fn().mockResolvedValue(options.lines ?? [{ kind: "sale", paymentId: "pay-1" }]),
    hasLinePaidOutsideStripe: vi.fn().mockResolvedValue(false),
    hasLineTransfers: async () => false,
  };
  const service = new ConnectTransferInitiationService(
    silentLog as never,
    {
      findLegalEntityById: vi.fn().mockResolvedValue({ stripeConnectAccountId: "acct_1" }),
      findStripeChargeIdByPaymentId: vi
        .fn()
        .mockResolvedValue("chargeId" in options ? options.chargeId : "ch_1"),
    } as never,
    {
      get: () => ({
        charges: {
          retrieve: async () => {
            if (options.retrieveFails) throw new Error("stripe_unreachable");
            return { currency: options.chargeCurrency ?? "gbp" };
          },
        },
      }),
    } as never,
    { syncAccountFromStripe: vi.fn().mockResolvedValue({ ready: true }) } as never,
    payoutRepository as never,
    undefined,
    undefined,
    inlinePayoutTransactions(),
  );
  return { service, payoutRepository };
}

describe("a transfer that must be funded by the buyer's payment", () => {
  beforeEach(() => {
    createConnectTransfer.mockReset().mockResolvedValue({ id: "tr_new" });
  });

  it("is sent from the sale's charge when there is one", async () => {
    const { service } = setup({});

    const result = await service.initiateTransfer("payout-1", { requireSourceCharge: true });

    expect(result).toEqual({ ok: true, stripeTransferId: "tr_new" });
    expect(createConnectTransfer).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ sourceChargeId: "ch_1" }),
    );
  });

  it.each([
    [
      "a sale with no payment (a private-sale deal)",
      { lines: [{ kind: "sale", paymentId: null }] },
    ],
    ["a payment with no charge", { chargeId: null }],
    ["a charge in another currency", { chargeCurrency: "eur" }],
  ])("is refused, with nothing sent and the payout untouched, for %s", async (_name, options) => {
    const { service, payoutRepository } = setup(options);

    const result = await service.initiateTransfer("payout-1", { requireSourceCharge: true });

    expect(result).toEqual({ ok: false, reason: "source_charge_unavailable" });
    expect(createConnectTransfer).not.toHaveBeenCalled();
    expect(payoutRepository.updateStatusIfCurrent).not.toHaveBeenCalled();
  });

  it("tells Stripe not answering from there being no charge, and sends nothing", async () => {
    const { service, payoutRepository } = setup({ retrieveFails: true });

    const result = await service.initiateTransfer("payout-1", { requireSourceCharge: true });

    expect(result).toEqual({ ok: false, reason: "source_lookup_failed" });
    expect(createConnectTransfer).not.toHaveBeenCalled();
    expect(payoutRepository.updateStatusIfCurrent).not.toHaveBeenCalled();
  });

  it("still sends without a source when the caller did not ask for one", async () => {
    const { service } = setup({ chargeId: null });

    const result = await service.initiateTransfer("payout-1");

    expect(result).toEqual({ ok: true, stripeTransferId: "tr_new" });
    expect(createConnectTransfer).toHaveBeenCalledWith(
      expect.anything(),
      expect.not.objectContaining({ sourceChargeId: expect.anything() }),
    );
  });
});
