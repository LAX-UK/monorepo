import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import type { IStripeClientFactory } from "../../lib/stripe-client.js";
import { paymentProviderErrorFromUnknown } from "../payment/payment-service-errors.js";
import {
  RefundSourceAccountUnknownError,
  StripeRefundSourceGuard,
  senderIsKnown,
} from "./refund-source-guard.js";
import { StripePaymentGateway } from "./stripe-payment-gateway.js";

const funded = (sortCode: string | null, last4: string | null) => ({
  type: "funded",
  funded: {
    bank_transfer: { gb_bank_transfer: { sort_code: sortCode, account_number_last4: last4 } },
  },
});

function guardWith(opts: {
  chargeType?: string;
  customer?: string | null;
  transactions?: unknown[];
  hasMore?: boolean;
}) {
  const stripe = {
    charges: {
      retrieve: vi.fn().mockResolvedValue({
        payment_method_details: { type: opts.chargeType ?? "customer_balance" },
        customer: opts.customer === undefined ? "cus_1" : opts.customer,
      }),
    },
    paymentIntents: { retrieve: vi.fn() },
    customers: {
      listCashBalanceTransactions: vi
        .fn()
        .mockResolvedValue({ data: opts.transactions ?? [], has_more: opts.hasMore ?? false }),
    },
  };
  const factory: IStripeClientFactory = {
    get: () => stripe as unknown as Stripe,
    require: () => stripe as unknown as Stripe,
  };
  return { guard: new StripeRefundSourceGuard(factory), stripe };
}

describe("senderIsKnown", () => {
  it("accepts one account reported in full, however it is written", () => {
    expect(
      senderIsKnown([
        { sortCode: "12-34-56", accountLast4: "5678" },
        { sortCode: "123456", accountLast4: "5678" },
      ]),
    ).toBe(true);
  });

  it.each([
    ["no sender", []],
    ["a missing sort code", [{ sortCode: null, accountLast4: "5678" }]],
    ["a missing account ending", [{ sortCode: "123456", accountLast4: null }]],
    ["a malformed sort code", [{ sortCode: "12345", accountLast4: "5678" }]],
    [
      "two different accounts",
      [
        { sortCode: "123456", accountLast4: "5678" },
        { sortCode: "123456", accountLast4: "9999" },
      ],
    ],
  ])("refuses %s", (_name, senders) => {
    expect(senderIsKnown(senders)).toBe(false);
  });
});

describe("StripeRefundSourceGuard", () => {
  it("lets a card charge through without reading the balance", async () => {
    const { guard, stripe } = guardWith({ chargeType: "card" });
    await expect(guard.assertKnown({ chargeId: "ch_1" })).resolves.toBeUndefined();
    expect(stripe.customers.listCashBalanceTransactions).not.toHaveBeenCalled();
  });

  it("lets a bank transfer from one reported account through", async () => {
    const { guard } = guardWith({ transactions: [funded("123456", "5678")] });
    await expect(guard.assertKnown({ chargeId: "ch_1" })).resolves.toBeUndefined();
  });

  it.each([
    ["Stripe reported no sender", { transactions: [] }],
    ["the sender has no sort code", { transactions: [funded(null, "5678")] }],
    [
      "two accounts funded the balance",
      { transactions: [funded("123456", "5678"), funded("654321", "1111")] },
    ],
    [
      "there are more transfers than were read",
      { transactions: [funded("123456", "5678")], hasMore: true },
    ],
    ["the charge has no customer", { customer: null, transactions: [funded("123456", "5678")] }],
  ])("refuses a bank transfer when %s", async (_name, opts) => {
    const { guard } = guardWith(opts);
    await expect(guard.assertKnown({ chargeId: "ch_1" })).rejects.toBeInstanceOf(
      RefundSourceAccountUnknownError,
    );
  });

  it("reads a PaymentIntent's latest charge when there is no charge id", async () => {
    const { guard, stripe } = guardWith({ transactions: [] });
    stripe.paymentIntents.retrieve.mockResolvedValue({
      latest_charge: { payment_method_details: { type: "customer_balance" }, customer: "cus_1" },
    });
    await expect(guard.assertKnown({ paymentIntentId: "pi_1" })).rejects.toBeInstanceOf(
      RefundSourceAccountUnknownError,
    );
  });
});

describe("StripePaymentGateway.createRefund with the source guard", () => {
  it("makes no refund when the sending account is unknown, and the callers read it as a refusal", async () => {
    const create = vi.fn();
    const stripe = { refunds: { create } } as unknown as Stripe;
    const factory: IStripeClientFactory = { get: () => stripe, require: () => stripe };
    const guard = {
      assertKnown: vi.fn().mockRejectedValue(new RefundSourceAccountUnknownError()),
    };
    const gateway = new StripePaymentGateway(
      { STRIPE_SECRET_KEY: "sk_test" },
      factory,
      null,
      guard,
    );

    const error = await gateway.createRefund({ chargeId: "ch_1", amount: 100 }).catch((e) => e);

    expect(error).toBeInstanceOf(RefundSourceAccountUnknownError);
    expect(create).not.toHaveBeenCalled();
    const mapped = paymentProviderErrorFromUnknown(error);
    expect(mapped.status).toBe(409);
    expect(mapped.stripeCode).toBe("source_account_unknown");
    expect(mapped.message).toMatch(/refund it by bank to the source account/i);
  });

  it("refunds as before when the source is known", async () => {
    const create = vi
      .fn()
      .mockResolvedValue({ id: "re_1", status: "succeeded", amount: 100, charge: "ch_1" });
    const stripe = { refunds: { create } } as unknown as Stripe;
    const factory: IStripeClientFactory = { get: () => stripe, require: () => stripe };
    const guard = { assertKnown: vi.fn().mockResolvedValue(undefined) };
    const gateway = new StripePaymentGateway(
      { STRIPE_SECRET_KEY: "sk_test" },
      factory,
      null,
      guard,
    );

    const result = await gateway.createRefund({ chargeId: "ch_1", amount: 100 });

    expect(result).toMatchObject({ kind: "created", refundId: "re_1" });
    expect(guard.assertKnown).toHaveBeenCalledWith({ chargeId: "ch_1", amount: 100 });
  });
});
