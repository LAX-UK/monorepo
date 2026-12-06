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
  return { stripe, port: new StripeSdkTransferCheckPort(stripe as unknown as Stripe) };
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
      expect.objectContaining({ amount: 5, currency: "gbp", source_transaction: "ch_1" }),
      { idempotencyKey: "run:key" },
    );
  });

  it("refuses a live-mode account", async () => {
    const { port } = fakeStripe({
      balance: { retrieve: vi.fn().mockResolvedValue({ livemode: true }) },
    });
    await expect(port.assertTestMode()).rejects.toThrow("live mode");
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
