import Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import type { IStripeClientFactory } from "../../lib/stripe-client.js";
import { StripePaymentGateway } from "./stripe-payment-gateway.js";

function injectStripeClient(gateway: StripePaymentGateway, stripe: Stripe) {
  (gateway as unknown as { stripeFactory: IStripeClientFactory }).stripeFactory = {
    get: () => stripe,
    require: () => stripe,
  };
}

function noopStripeFactory(): IStripeClientFactory {
  return {
    get: () => null,
    require: () => {
      throw new Error("Stripe not configured");
    },
  };
}

describe("StripePaymentGateway", () => {
  it("capture succeeds via retrieve when capture errors with unexpected_state but PI is succeeded", async () => {
    const gateway = new StripePaymentGateway({ STRIPE_SECRET_KEY: "sk_test" }, noopStripeFactory());
    const mockStripe = {
      paymentIntents: {
        capture: vi.fn().mockRejectedValue(
          new Stripe.errors.StripeInvalidRequestError({
            message: "cannot capture",
            type: "invalid_request_error",
            code: "payment_intent_unexpected_state",
          } as never),
        ),
        retrieve: vi.fn().mockResolvedValue({
          id: "pi_1",
          object: "payment_intent",
          status: "succeeded",
          latest_charge: "ch_from_retrieve",
        }),
      },
      refunds: { create: vi.fn() },
    };
    injectStripeClient(gateway, mockStripe as unknown as Stripe);

    const pi = await gateway.capturePaymentIntent("pi_1");
    expect(pi.status).toBe("succeeded");
    expect(pi.latest_charge).toBe("ch_from_retrieve");
    expect(mockStripe.paymentIntents.retrieve).toHaveBeenCalledWith("pi_1");
  });

  it("createCardCheckoutSession uses idempotency key and lot display fields", async () => {
    const gateway = new StripePaymentGateway({ STRIPE_SECRET_KEY: "sk_test" }, noopStripeFactory());
    const sessionsCreate = vi.fn().mockResolvedValue({
      id: "cs_1",
      url: "https://checkout.stripe.com/pay/cs_1",
      payment_intent: "pi_checkout",
    });
    const mockStripe = {
      paymentIntents: { capture: vi.fn(), retrieve: vi.fn() },
      refunds: { create: vi.fn() },
      checkout: { sessions: { create: sessionsCreate, retrieve: vi.fn() } },
      charges: { search: vi.fn() },
    };
    injectStripeClient(gateway, mockStripe as unknown as Stripe);

    const result = await gateway.createCardCheckoutSession({
      paymentId: "pay_1",
      lotId: "lot_1",
      amountCents: 12500,
      currency: "gbp",
      buyerEmail: "buyer@test.com",
      successUrl: "https://app/success",
      cancelUrl: "https://app/cancel",
      lineItems: [
        {
          name: "Hammer price — Blue Study",
          description: "Lot 42 · LAX auction settlement",
          unitAmountCents: 10000,
          images: ["https://cdn.test/lot.jpg"],
        },
        {
          name: "Buyer's premium (25%)",
          unitAmountCents: 2500,
        },
      ],
      paymentIntentDescription: "Auction settlement — Blue Study (lot 42)",
      statementDescriptorSuffix: "LOT 42",
    });

    expect(result.url).toContain("checkout.stripe.com");
    expect(result.paymentIntentId).toBe("pi_checkout");
    expect(sessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        locale: "en-GB",
        metadata: expect.objectContaining({
          paymentId: "pay_1",
          lotId: "lot_1",
          checkoutRail: "card",
        }),
        custom_text: expect.objectContaining({
          submit: expect.objectContaining({ message: expect.stringContaining("LAX") }),
        }),
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({
              unit_amount: 10000,
              product_data: expect.objectContaining({
                name: "Hammer price — Blue Study",
                images: ["https://cdn.test/lot.jpg"],
              }),
            }),
          }),
          expect.objectContaining({
            price_data: expect.objectContaining({
              unit_amount: 2500,
              product_data: expect.objectContaining({ name: "Buyer's premium (25%)" }),
            }),
          }),
        ],
        payment_intent_data: expect.objectContaining({
          description: "Auction settlement — Blue Study (lot 42)",
          statement_descriptor_suffix: "LOT 42",
          receipt_email: "buyer@test.com",
        }),
      }),
      { idempotencyKey: "checkout:card:payment:pay_1" },
    );
  });

  it("createBankTransferCheckoutSession uses gb_bank_transfer and separate idempotency key", async () => {
    const gateway = new StripePaymentGateway({ STRIPE_SECRET_KEY: "sk_test" }, noopStripeFactory());
    const sessionsCreate = vi.fn().mockResolvedValue({
      id: "cs_bank",
      url: "https://checkout.stripe.com/pay/cs_bank",
      payment_intent: "pi_bank",
    });
    const mockStripe = {
      paymentIntents: { capture: vi.fn(), retrieve: vi.fn() },
      refunds: { create: vi.fn() },
      checkout: { sessions: { create: sessionsCreate, retrieve: vi.fn() } },
      charges: { search: vi.fn() },
    };
    injectStripeClient(gateway, mockStripe as unknown as Stripe);

    await gateway.createBankTransferCheckoutSession({
      paymentId: "pay_2",
      lotId: "lot_2",
      amountCents: 25000000,
      currency: "gbp",
      buyerEmail: "buyer@test.com",
      successUrl: "https://app/success",
      cancelUrl: "https://app/cancel",
      stripeCustomerId: "cus_1",
      lineItems: [
        {
          name: "High value lot",
          unitAmountCents: 25000000,
        },
      ],
      paymentIntentDescription: "Auction settlement — High value lot (lot 2)",
      statementDescriptorSuffix: "LOT 2",
    });

    expect(sessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: "cus_1",
        payment_method_types: ["customer_balance"],
        payment_method_options: {
          customer_balance: {
            funding_type: "bank_transfer",
            bank_transfer: { type: "gb_bank_transfer" },
          },
        },
      }),
      { idempotencyKey: "checkout:bank:payment:pay_2" },
    );
  });

  it("createRefund maps charge_already_refunded to already_refunded result", async () => {
    const gateway = new StripePaymentGateway({ STRIPE_SECRET_KEY: "sk_test" }, noopStripeFactory());
    const mockStripe = {
      paymentIntents: { capture: vi.fn(), retrieve: vi.fn() },
      refunds: {
        create: vi.fn().mockRejectedValue(
          new Stripe.errors.StripeInvalidRequestError({
            message: "already refunded",
            type: "invalid_request_error",
            code: "charge_already_refunded",
          } as never),
        ),
      },
    };
    injectStripeClient(gateway, mockStripe as unknown as Stripe);

    const r = await gateway.createRefund({ chargeId: "ch_1", amount: 100 });
    expect(r).toEqual({ kind: "already_refunded" });
  });

  it("createRefund passes idempotency key", async () => {
    const gateway = new StripePaymentGateway({ STRIPE_SECRET_KEY: "sk_test" }, noopStripeFactory());
    const refundsCreate = vi.fn().mockResolvedValue({ id: "re_1" });
    const mockStripe = {
      paymentIntents: { capture: vi.fn(), retrieve: vi.fn() },
      refunds: { create: refundsCreate },
    };
    injectStripeClient(gateway, mockStripe as unknown as Stripe);

    await gateway.createRefund({ chargeId: "ch_1", amount: 100 });

    expect(refundsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ charge: "ch_1", amount: 100 }),
      { idempotencyKey: "refund:ch_1:100" },
    );
  });

  it("expireCheckoutSession reports the session's final status, and leaves a completed one", async () => {
    const gateway = new StripePaymentGateway({ STRIPE_SECRET_KEY: "sk_test" }, noopStripeFactory());
    const expire = vi.fn().mockResolvedValue({ id: "cs_open", status: "expired" });
    const retrieve = vi.fn(async (id: string) => ({
      id,
      status: id === "cs_open" ? "open" : "complete",
    }));
    injectStripeClient(gateway, {
      checkout: { sessions: { retrieve, expire } },
    } as unknown as Stripe);

    await expect(gateway.expireCheckoutSession("cs_open")).resolves.toBe("expired");
    // Paid between the caller's read and this one: left as it is, and said so.
    await expect(gateway.expireCheckoutSession("cs_paid")).resolves.toBe("complete");
    expect(expire).toHaveBeenCalledTimes(1);
    expect(expire).toHaveBeenCalledWith("cs_open");
  });

  it("expireCheckoutSession returns null when Stripe is not configured", async () => {
    const gateway = new StripePaymentGateway({ STRIPE_SECRET_KEY: "sk_test" }, noopStripeFactory());
    await expect(gateway.expireCheckoutSession("cs_1")).resolves.toBeNull();
  });

  it("revokeOpenCheckoutForPayment expires open sessions and cancels the payment intent", async () => {
    const gateway = new StripePaymentGateway({ STRIPE_SECRET_KEY: "sk_test" }, noopStripeFactory());
    const sessionsExpire = vi.fn().mockResolvedValue({ id: "cs_1", status: "expired" });
    const sessionsList = vi.fn().mockResolvedValue({
      data: [{ id: "cs_1", status: "open" }],
    });
    const paymentIntentsCancel = vi.fn().mockResolvedValue({ id: "pi_1", status: "canceled" });
    const mockStripe = {
      paymentIntents: {
        capture: vi.fn(),
        retrieve: vi.fn(),
        cancel: paymentIntentsCancel,
        search: vi.fn(),
      },
      refunds: { create: vi.fn() },
      checkout: {
        sessions: {
          create: vi.fn(),
          retrieve: vi.fn(),
          list: sessionsList,
          expire: sessionsExpire,
        },
      },
      charges: { search: vi.fn() },
    };
    injectStripeClient(gateway, mockStripe as unknown as Stripe);

    await gateway.revokeOpenCheckoutForPayment("pay_1", "pi_1");

    expect(sessionsList).toHaveBeenCalledWith({ payment_intent: "pi_1", limit: 10 });
    expect(sessionsExpire).toHaveBeenCalledWith("cs_1");
    expect(paymentIntentsCancel).toHaveBeenCalledWith(
      "pi_1",
      {},
      { idempotencyKey: "cancel:pi_1" },
    );
  });

  describe("revoke closes the sessions recorded for the invoice", () => {
    const sessionWith = (status: string, id: string) => ({ id, status });

    const setup = (
      sessions: { stripeSessionId: string; closedAt: Date | null }[],
      stripeStatus: Record<string, string>,
    ) => {
      const markClosed = vi.fn().mockResolvedValue(undefined);
      const listSessions = vi
        .fn()
        .mockResolvedValue(
          sessions.map((s) => ({ ...s, rail: "card", parametersFingerprint: null })),
        );
      const expire = vi.fn(async (id: string) => sessionWith("expired", id));
      const gateway = new StripePaymentGateway(
        { STRIPE_SECRET_KEY: "sk_test" },
        noopStripeFactory(),
        {
          listSessions,
          markClosed,
        },
      );
      const search = vi.fn().mockResolvedValue({ data: [] });
      injectStripeClient(gateway, {
        paymentIntents: { cancel: vi.fn(), retrieve: vi.fn(), search },
        checkout: {
          sessions: {
            retrieve: vi.fn(async (id: string) => sessionWith(stripeStatus[id] ?? "open", id)),
            list: vi.fn().mockResolvedValue({ data: [] }),
            expire,
          },
        },
      } as unknown as Stripe);
      return { gateway, expire, markClosed, listSessions };
    };

    it("expires an open card session that has no payment intent yet", async () => {
      const { gateway, expire, markClosed, listSessions } = setup(
        [{ stripeSessionId: "cs_card", closedAt: null }],
        {},
      );

      await gateway.revokeOpenCheckoutForPayment("pay_1", null);

      expect(listSessions).toHaveBeenCalledWith("pay_1");
      expect(expire).toHaveBeenCalledWith("cs_card");
      expect(markClosed).toHaveBeenCalledWith("cs_card");
    });

    it("leaves a session already known closed, and one the buyer completed, as they are", async () => {
      const { gateway, expire, markClosed } = setup(
        [
          { stripeSessionId: "cs_closed", closedAt: new Date() },
          { stripeSessionId: "cs_paid", closedAt: null },
        ],
        { cs_paid: "complete" },
      );

      await gateway.revokeOpenCheckoutForPayment("pay_1", null);

      expect(expire).not.toHaveBeenCalled();
      expect(markClosed).not.toHaveBeenCalled();
    });

    it("tries every session before raising the first failure", async () => {
      const { gateway, expire, markClosed } = setup(
        [
          { stripeSessionId: "cs_a", closedAt: null },
          { stripeSessionId: "cs_b", closedAt: null },
        ],
        {},
      );
      expire.mockRejectedValueOnce(new Error("stripe down"));

      await expect(gateway.revokeOpenCheckoutForPayment("pay_1", null)).rejects.toThrow(
        "stripe down",
      );

      expect(expire).toHaveBeenCalledTimes(2);
      expect(markClosed).toHaveBeenCalledWith("cs_b");
    });
  });

  it("still cancels the recorded intent when a ledger session fails to expire", async () => {
    const cancel = vi.fn().mockResolvedValue({ id: "pi_1", status: "canceled" });
    const gateway = new StripePaymentGateway(
      { STRIPE_SECRET_KEY: "sk_test" },
      noopStripeFactory(),
      {
        listSessions: vi
          .fn()
          .mockResolvedValue([
            { stripeSessionId: "cs_a", closedAt: null, rail: "card", parametersFingerprint: null },
          ]),
        markClosed: vi.fn(),
      },
    );
    injectStripeClient(gateway, {
      paymentIntents: { cancel, retrieve: vi.fn(), search: vi.fn() },
      checkout: {
        sessions: {
          retrieve: vi.fn().mockResolvedValue({ id: "cs_a", status: "open" }),
          list: vi.fn().mockResolvedValue({ data: [] }),
          expire: vi.fn().mockRejectedValue(new Error("stripe down")),
        },
      },
    } as unknown as Stripe);

    await expect(gateway.revokeOpenCheckoutForPayment("pay_1", "pi_1")).rejects.toThrow(
      "stripe down",
    );

    expect(cancel).toHaveBeenCalledWith("pi_1", {}, { idempotencyKey: "cancel:pi_1" });
  });

  describe("revoke when the intent cannot be cancelled", () => {
    const unexpectedState = () =>
      new Stripe.errors.StripeInvalidRequestError({
        message: "cannot cancel",
        type: "invalid_request_error",
        code: "payment_intent_unexpected_state",
      } as never);

    const gatewayWith = (cancel: ReturnType<typeof vi.fn>, retrieve: ReturnType<typeof vi.fn>) => {
      const gateway = new StripePaymentGateway(
        { STRIPE_SECRET_KEY: "sk_test" },
        noopStripeFactory(),
      );
      injectStripeClient(gateway, {
        paymentIntents: { cancel, retrieve, search: vi.fn() },
        checkout: {
          sessions: { list: vi.fn().mockResolvedValue({ data: [] }), expire: vi.fn() },
        },
      } as unknown as Stripe);
      return gateway;
    };

    it("accepts an intent that is already cancelled", async () => {
      const gateway = gatewayWith(
        vi.fn().mockRejectedValue(unexpectedState()),
        vi.fn().mockResolvedValue({ id: "pi_1", status: "canceled" }),
      );
      await expect(gateway.revokeOpenCheckoutForPayment("pay_1", "pi_1")).resolves.toBeUndefined();
    });

    it.each(["processing", "succeeded"])("raises when the intent is %s", async (status) => {
      const gateway = gatewayWith(
        vi.fn().mockRejectedValue(unexpectedState()),
        vi.fn().mockResolvedValue({ id: "pi_1", status }),
      );
      await expect(gateway.revokeOpenCheckoutForPayment("pay_1", "pi_1")).rejects.toThrow(
        "cannot cancel",
      );
    });

    it("accepts an intent Stripe no longer has, and raises any other failure", async () => {
      const missing = new Stripe.errors.StripeInvalidRequestError({
        message: "gone",
        type: "invalid_request_error",
        code: "resource_missing",
      } as never);
      await expect(
        gatewayWith(vi.fn().mockRejectedValue(missing), vi.fn()).revokeOpenCheckoutForPayment(
          "pay_1",
          "pi_1",
        ),
      ).resolves.toBeUndefined();
      await expect(
        gatewayWith(
          vi.fn().mockRejectedValue(new Error("network")),
          vi.fn(),
        ).revokeOpenCheckoutForPayment("pay_1", "pi_1"),
      ).rejects.toThrow("network");
    });
  });
});
