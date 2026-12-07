import { describe, expect, it, vi } from "vitest";
import { ConnectPayoutFailedHandler } from "./connect-payout-failed.handler.js";

const claim = vi.hoisted(() => vi.fn());
vi.mock("../../../lib/stripe-processed-event.js", () => ({
  tryClaimProcessedStripeEvent: claim,
}));

const event = (over: Record<string, unknown> = {}) =>
  ({
    id: "evt_1",
    type: "payout.failed",
    account: "acct_seller",
    data: {
      object: {
        object: "payout",
        id: "po_1",
        amount: 123_456,
        currency: "gbp",
        failure_code: "account_closed",
        ...over,
      },
    },
  }) as never;

function setup(found: unknown = { id: "entity-1" }) {
  claim.mockReset().mockResolvedValue({ claimed: true });
  const publish = vi.fn().mockResolvedValue(undefined);
  const record = vi.fn().mockResolvedValue(undefined);
  const handler = new ConnectPayoutFailedHandler({
    transactionRunner: { runInTransaction: (fn: (tx: unknown) => unknown) => fn({}) } as never,
    accounts: { findLegalEntityRowByStripeAccountId: vi.fn().mockResolvedValue(found) },
    events: { publish, withTx: () => ({ publish }) } as never,
    unappliedMoney: { record },
  });
  return { handler, publish, record };
}

describe("ConnectPayoutFailedHandler", () => {
  it("records the returned payout on the seller and raises one finance task for it", async () => {
    const { handler, publish, record } = setup();

    await expect(handler.handle(event())).resolves.toEqual({ processed: true });

    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        aggregateType: "legal_entity",
        aggregateId: "entity-1",
        eventType: "payout.seller_bank_payout_failed",
        payload: expect.objectContaining({
          stripePayoutId: "po_1",
          amountMinor: 123_456,
          currency: "GBP",
          failureCode: "account_closed",
        }),
      }),
    );
    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        reason: "seller_bank_payout_failed",
        stripeEventId: "seller_bank_payout_failed:po_1",
        amountCents: 123_456,
        currency: "GBP",
      }),
      "entity-1",
    );
  });

  it("does nothing a second time for an event already handled", async () => {
    const { handler, publish, record } = setup();
    claim.mockResolvedValue({ claimed: false });

    await expect(handler.handle(event())).resolves.toEqual({ processed: true });

    expect(publish).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("is not processed for an account that is not a seller here", async () => {
    const { handler, publish, record } = setup(null);
    await expect(handler.handle(event())).resolves.toEqual({ processed: false });
    expect(publish).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("is not processed for an event with no connected account or no payout in it", async () => {
    const { handler } = setup();
    await expect(
      handler.handle({ ...(event() as object), account: undefined } as never),
    ).resolves.toEqual({
      processed: false,
    });
    await expect(handler.handle(event({ object: "card" }))).resolves.toEqual({ processed: false });
  });
});
