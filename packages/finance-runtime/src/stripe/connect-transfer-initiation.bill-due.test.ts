import StripeSdk from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inlinePayoutTransactions } from "./connect-transfer-initiation.test-util.js";

const createConnectTransfer = vi.fn();
const decideConnectTransfer = vi.fn();
vi.mock("@auction/stripe-connect", () => ({
  createConnectTransfer,
  connectTransferBlockMessage: () => "blocked",
  decideConnectTransfer,
}));
vi.mock("./stripe-retries.js", () => ({
  executeWithStripeRetries: <T>(run: () => Promise<T>) => run(),
}));

const { ConnectTransferInitiationService } = await import(
  "./connect-transfer-initiation.service.js"
);

const silentLog = { warn: () => {}, error: () => {}, info: () => {} };

type Setup = {
  status?: string;
  netAmount?: string;
  casMiss?: boolean;
  connectReady?: boolean;
  paidOutsideStripe?: boolean;
};

/** The transfer step over fakes, with every event written in its transaction recorded. */
function setup(options: Setup = {}) {
  const payout = {
    id: "payout-1",
    status: options.status ?? "scheduled",
    legalEntityId: "entity-1",
    netAmount: options.netAmount ?? "95.00",
    currency: "GBP",
    processedAt: null as Date | null,
    failureReason: null as string | null,
    stripeTransferId: null as string | null,
    createdAt: new Date("2040-01-01T00:00:00Z"),
  };
  const published: Array<{ eventType: string; payload: Record<string, unknown> }> = [];
  const publish = vi.fn(async (event: (typeof published)[number]) => {
    published.push(event);
  });
  const payoutRepository = {
    findById: vi.fn(async () => ({ ...payout })),
    updateStatusIfCurrent: vi.fn(
      async (_id: string, expected: string, patch: Record<string, unknown>) => {
        if (options.casMiss || payout.status !== expected) return null;
        Object.assign(payout, patch);
        return { ...payout };
      },
    ),
    listLines: vi.fn().mockResolvedValue([]),
  };
  const base = inlinePayoutTransactions();
  const service = new ConnectTransferInitiationService(
    silentLog as never,
    {
      findLegalEntityById: vi.fn().mockResolvedValue({ stripeConnectAccountId: "acct_1" }),
      findStripeChargeIdByPaymentId: vi.fn(),
    } as never,
    { get: () => ({}) } as never,
    {
      syncAccountFromStripe: vi.fn().mockResolvedValue({ ready: options.connectReady ?? true }),
    } as never,
    payoutRepository as never,
    undefined,
    undefined,
    {
      ...base,
      events: { withTx: () => ({ publish }) },
      payoutRepoForTx: (root, tx) => ({
        ...base.payoutRepoForTx?.(root, tx),
        hasLinePaidOutsideStripe: async () => options.paidOutsideStripe ?? false,
        hasLineTransfers: async () => false,
      }),
    },
  );
  return { payout, published, publish, service };
}

const stripeRefused = () =>
  new StripeSdk.errors.StripeInvalidRequestError({
    message: "Insufficient funds",
    code: "balance_insufficient",
  });

describe("ConnectTransferInitiationService: telling the books a payout stopped taking lines", () => {
  beforeEach(() => {
    createConnectTransfer.mockReset().mockResolvedValue({ id: "tr_1" });
    decideConnectTransfer.mockReset().mockResolvedValue({ kind: "create" });
  });

  it("announces the payout once, with its final net, when its transfer starts", async () => {
    const { payout, published, service } = setup();

    await expect(service.initiateTransfer("payout-1")).resolves.toMatchObject({ ok: true });

    expect(payout.status).toBe("in_transit");
    expect(published).toEqual([
      {
        aggregateType: "payout",
        aggregateId: "payout-1",
        eventType: "payout.bill_due",
        payload: {
          legalEntityId: "entity-1",
          netAmount: "95.00",
          currency: "GBP",
          status: "in_transit",
        },
        actorUserId: null,
        actingLegalEntityId: "entity-1",
      },
    ]);
  });

  it("announces it when the transfer fails and the payout becomes failed", async () => {
    const { payout, published, service } = setup();
    createConnectTransfer.mockRejectedValue(stripeRefused());

    await service.initiateTransfer("payout-1");

    expect(payout.status).toBe("failed");
    expect(published.map((e) => [e.eventType, e.payload.status])).toEqual([
      ["payout.bill_due", "failed"],
    ]);
  });

  it("announces it when Stripe already holds a transfer and the payout is blocked", async () => {
    const { payout, published, service } = setup();
    decideConnectTransfer.mockResolvedValue({
      kind: "block",
      reason: "amount_mismatch",
      transferIds: ["tr_x"],
    });

    await service.initiateTransfer("payout-1");

    expect(payout.status).toBe("transfer_blocked");
    expect(published.map((e) => [e.eventType, e.payload.status])).toEqual([
      ["payout.bill_due", "transfer_blocked"],
    ]);
  });

  it("announces it again on a staff retry of a failed payout (the books skip a bill they hold)", async () => {
    const { payout, published, service } = setup({ status: "failed" });

    await service.initiateTransfer("payout-1", { retryFailed: true });

    expect(payout.status).toBe("in_transit");
    expect(published.map((e) => e.eventType)).toEqual(["payout.bill_due"]);
  });

  it("announces nothing when the payout is kept open after a failed attempt", async () => {
    const { payout, published, service } = setup();
    createConnectTransfer.mockRejectedValue(stripeRefused());

    await service.initiateTransfer("payout-1", { keepScheduledOnTransferFailure: true });

    expect(payout.status).toBe("scheduled");
    expect(published).toEqual([]);
  });

  it("announces nothing when the seller's account is not ready", async () => {
    const { payout, published, service } = setup({ connectReady: false });

    await expect(service.initiateTransfer("payout-1")).resolves.toMatchObject({
      reason: "connect_not_ready",
    });

    expect(payout.status).toBe("scheduled");
    expect(published).toEqual([]);
  });

  it("announces nothing when the payout stays open to be paid by hand", async () => {
    const { payout, published, service } = setup({ paidOutsideStripe: true });

    await service.initiateTransfer("payout-1");

    expect(payout.status).toBe("scheduled");
    expect(published).toEqual([]);
  });

  it.each([
    ["owes nothing", "0.00", "paid"],
    ["is negative", "-12.00", "clawback_pending"],
  ])("announces nothing for a payout that %s", async (_name, net, status) => {
    const { payout, published, service } = setup({ netAmount: net });

    await service.initiateTransfer("payout-1");

    expect(payout.status).toBe(status);
    expect(published).toEqual([]);
  });

  it("announces nothing when another press moved the payout first", async () => {
    const { published, service } = setup({ casMiss: true });

    await service.initiateTransfer("payout-1");

    expect(published).toEqual([]);
  });

  it("fails the step, and so the move, when the event cannot be written", async () => {
    const { publish, service } = setup();
    publish.mockRejectedValueOnce(new Error("outbox_unavailable"));

    await expect(service.initiateTransfer("payout-1")).rejects.toThrow("outbox_unavailable");
  });
});
