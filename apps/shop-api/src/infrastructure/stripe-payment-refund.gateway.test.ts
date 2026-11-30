import { beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("stripe", () => {
  class StripeConnectionError extends Error {}
  class StripeRateLimitError extends Error {}
  class Stripe {
    static errors = { StripeConnectionError, StripeRateLimitError };
    refunds = { create, retrieve: vi.fn() };
  }
  return { default: Stripe };
});

const { createStripePaymentRefundGateway } = await import("./stripe-payment-refund.gateway.js");

describe("Stripe payment refund gateway", () => {
  beforeEach(() => {
    create.mockReset();
    create.mockResolvedValue({ id: "re_new" });
  });

  it("sends the send generation as metadata and the generation's idempotency key", async () => {
    const gateway = createStripePaymentRefundGateway({ secretKey: "sk_test_mock" });
    const result = await gateway.submitRefund({
      refundId: "ref-1",
      paymentIntentId: "pi_1",
      amountPence: 1500,
      generation: 2,
      idempotencyKey: "ref-1:retry-2",
    });
    expect(result).toEqual({ ok: true, stripeRefundId: "re_new" });
    expect(create).toHaveBeenCalledWith(
      {
        payment_intent: "pi_1",
        amount: 1500,
        metadata: { app: "shop", shop_refund_id: "ref-1", shop_refund_generation: "2" },
      },
      { idempotencyKey: "ref-1:retry-2" },
    );
  });
});
