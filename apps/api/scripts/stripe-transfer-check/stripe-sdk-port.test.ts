import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { StripeSdkTransferCheckPort } from "./stripe-sdk-port.js";

function fakeStripe(overrides: Record<string, unknown> = {}) {
  const stripe = {
    balance: {
      retrieve: vi.fn().mockResolvedValue({ livemode: false, available: [], pending: [] }),
    },
    transfers: {
      create: vi
        .fn()
        .mockResolvedValue({ id: "tr_1", amount: 5, amount_reversed: 0, reversed: false }),
    },
    ...overrides,
  };
  return { stripe, port: new StripeSdkTransferCheckPort(stripe as unknown as Stripe, "run-1") };
}

describe("StripeSdkTransferCheckPort", () => {
  it("creates a transfer tied to its source charge with the given idempotency key", async () => {
    const { stripe, port } = fakeStripe();
    await port.createTransfer({
      amount: 5,
      destination: "acct_1",
      sourceCharge: "ch_1",
      transferGroup: "g",
      idempotencyKey: "run:key",
    });
    expect(stripe.transfers.create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 5,
        currency: "gbp",
        source_transaction: "ch_1",
        metadata: { purpose: "transfer-check", runId: "run-1" },
      }),
      { idempotencyKey: "run:key" },
    );
  });

  it("confirms test mode only when Stripe says livemode is false", async () => {
    const { port } = fakeStripe();
    expect(await port.assertTestMode()).toBe("test");
  });

  it.each([true, undefined, null])("refuses when livemode is %s", async (livemode) => {
    const { port } = fakeStripe({
      balance: { retrieve: vi.fn().mockResolvedValue({ livemode }) },
    });
    await expect(port.assertTestMode()).rejects.toThrow("did not confirm test mode");
  });

  it("uses a card with pending funds only when asked", async () => {
    const create = vi.fn().mockResolvedValue({ latest_charge: "ch_1", status: "succeeded" });
    const { port } = fakeStripe({ paymentIntents: { create } });
    await port.createCharge({ amount: 1, funds: "available", idempotencyKey: "a" });
    await port.createCharge({ amount: 1, funds: "pending", idempotencyKey: "b" });
    expect(create.mock.calls[0]?.[0].payment_method).toBe("pm_card_bypassPending");
    expect(create.mock.calls[1]?.[0].payment_method).toBe("pm_card_visa");
  });

  it("records the group, source charge and destination payment of a transfer", async () => {
    const { port } = fakeStripe({
      transfers: {
        retrieve: vi.fn().mockResolvedValue({
          id: "tr_1",
          amount: 5,
          amount_reversed: 0,
          reversed: false,
          transfer_group: "g",
          source_transaction: "ch_1",
          destination_payment: "py_1",
        }),
      },
    });
    expect(await port.getTransfer("tr_1")).toMatchObject({
      transferGroup: "g",
      sourceTransaction: "ch_1",
      destinationPayment: "py_1",
    });
  });

  it("adds up only GBP balances", async () => {
    const { port } = fakeStripe({
      balance: {
        retrieve: vi.fn().mockResolvedValue({
          available: [
            { currency: "gbp", amount: 100 },
            { currency: "usd", amount: 999 },
          ],
          pending: [{ currency: "gbp", amount: 7 }],
        }),
      },
    });
    expect(await port.balance()).toEqual({ available: 100, pending: 7 });
  });
});
