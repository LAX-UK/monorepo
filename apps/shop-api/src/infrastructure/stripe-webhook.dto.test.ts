import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import {
  isShopOwnedPaymentIntentMetadata,
  parseChargeRefunded,
  parseCheckoutSessionAsyncPaymentFailed,
  parseCheckoutSessionCompleted,
  parseCheckoutSessionExpired,
  parseDisputeEvent,
  parseOriginalSalePaymentLinkPaid,
  parseStripeRefundEvent,
} from "./stripe-webhook.dto.js";

describe("stripe webhook DTO", () => {
  describe("express checkout (Elements-mode) sessions", () => {
    const ORDER = "11111111-1111-4111-8111-111111111111";
    const express = (
      type: string,
      metadata: Record<string, string>,
      extra: Record<string, unknown> = {},
    ) =>
      ({
        id: "evt_express",
        type,
        created: 1_700_000_000,
        livemode: false,
        data: {
          object: {
            id: "cs_test_express",
            ui_mode: "custom",
            mode: "payment",
            metadata: { app: "shop", checkout: "express", basketId: "b-1", ...metadata },
            amount_total: 9_500,
            currency: "gbp",
            payment_status: "paid",
            payment_intent: "pi_express",
            customer_details: { email: "ada@example.com" },
            ...extra,
          },
        },
      }) as unknown as Stripe.Event;

    it("settles a confirmed express session through the same path and order as the hosted page", () => {
      expect(
        parseCheckoutSessionCompleted(
          express("checkout.session.completed", { orderId: ORDER, orderReference: "LAX-S-1" }),
        ),
      ).toEqual({
        eventId: "evt_express",
        paidAt: new Date(1_700_000_000 * 1000),
        orderId: ORDER,
        sessionId: "cs_test_express",
        amountTotalPence: 9_500,
        customerEmail: "ada@example.com",
        paymentIntentId: "pi_express",
        livemode: false,
      });
    });

    it("ignores an express session the shopper never confirmed (no order was made)", () => {
      expect(parseCheckoutSessionCompleted(express("checkout.session.completed", {}))).toBeNull();
      expect(parseCheckoutSessionExpired(express("checkout.session.expired", {}))).toBeNull();
    });

    it("expires the order of an express session that ran out after confirm", () => {
      expect(
        parseCheckoutSessionExpired(
          express("checkout.session.expired", { orderId: ORDER }, { status: "expired" }),
        ),
      ).toEqual({ eventId: "evt_express", orderId: ORDER, sessionId: "cs_test_express" });
    });
  });

  it("parses checkout.session.completed", () => {
    const event = {
      id: "evt_1",
      type: "checkout.session.completed",
      created: 1_700_000_000,
      data: {
        object: {
          id: "cs_test_completed",
          metadata: { app: "shop", orderId: "11111111-1111-4111-8111-111111111111" },
          amount_total: 4200,
          currency: "gbp",
          payment_status: "paid",
        },
      },
    } as unknown as Stripe.Event;
    expect(parseCheckoutSessionCompleted(event)).toEqual({
      eventId: "evt_1",
      paidAt: new Date(1_700_000_000 * 1000),
      orderId: "11111111-1111-4111-8111-111111111111",
      sessionId: "cs_test_completed",
      amountTotalPence: 4200,
      customerEmail: null,
      paymentIntentId: null,
      livemode: false,
    });
  });

  it("carries the PaymentIntent, whether Stripe sends its id or the object", () => {
    const base = {
      id: "evt_pi",
      type: "checkout.session.completed",
      created: 1_700_000_000,
    };
    const session = {
      id: "cs_test_pi",
      metadata: { app: "shop", orderId: "11111111-1111-4111-8111-111111111111" },
      amount_total: 4200,
      currency: "gbp",
      payment_status: "paid",
    };
    const byId = { ...base, data: { object: { ...session, payment_intent: "pi_1" } } };
    const byObject = { ...base, data: { object: { ...session, payment_intent: { id: "pi_2" } } } };
    expect(parseCheckoutSessionCompleted(byId as unknown as Stripe.Event)?.paymentIntentId).toBe(
      "pi_1",
    );
    expect(
      parseCheckoutSessionCompleted(byObject as unknown as Stripe.Event)?.paymentIntentId,
    ).toBe("pi_2");
  });

  it("parses checkout.session.async_payment_succeeded", () => {
    const event = {
      id: "evt_async_ok",
      type: "checkout.session.async_payment_succeeded",
      created: 1_700_000_001,
      data: {
        object: {
          id: "cs_test_async_ok",
          metadata: { app: "shop", orderId: "11111111-1111-4111-8111-111111111111" },
          amount_total: 4200,
          currency: "gbp",
          payment_status: "paid",
          customer_details: { email: "buyer@example.com" },
        },
      },
    } as unknown as Stripe.Event;
    expect(parseCheckoutSessionCompleted(event)).toMatchObject({
      eventId: "evt_async_ok",
      customerEmail: "buyer@example.com",
    });
  });

  it("parses checkout.session.async_payment_failed", () => {
    const event = {
      id: "evt_async_fail",
      type: "checkout.session.async_payment_failed",
      created: 1,
      data: {
        object: {
          id: "cs_test_async_fail",
          metadata: { app: "shop", orderId: "33333333-3333-4333-8333-333333333333" },
        },
      },
    } as unknown as Stripe.Event;
    expect(parseCheckoutSessionAsyncPaymentFailed(event)).toEqual({
      eventId: "evt_async_fail",
      orderId: "33333333-3333-4333-8333-333333333333",
      sessionId: "cs_test_async_fail",
    });
  });

  it("ignores foreign checkout sessions tagged for another product", () => {
    const event = {
      id: "evt_bid",
      type: "checkout.session.completed",
      created: 1,
      data: {
        object: {
          metadata: { app: "bid", paymentId: "pay_1" },
          amount_total: 4200,
          currency: "gbp",
          payment_status: "paid",
        },
      },
    } as unknown as Stripe.Event;
    expect(parseCheckoutSessionCompleted(event)).toBeNull();
  });

  it("returns null when payment is not settled", () => {
    const event = {
      id: "evt_unpaid",
      type: "checkout.session.completed",
      created: 1,
      data: {
        object: {
          metadata: { app: "shop", orderId: "11111111-1111-4111-8111-111111111111" },
          amount_total: 4200,
          currency: "gbp",
          payment_status: "unpaid",
        },
      },
    } as unknown as Stripe.Event;
    expect(parseCheckoutSessionCompleted(event)).toBeNull();
  });

  it("returns null when checkout metadata is missing", () => {
    const event = {
      id: "evt_2",
      type: "checkout.session.completed",
      created: 1,
      data: { object: { metadata: {}, amount_total: null } },
    } as unknown as Stripe.Event;
    expect(parseCheckoutSessionCompleted(event)).toBeNull();
  });

  it("parses checkout.session.expired", () => {
    const event = {
      id: "evt_3",
      type: "checkout.session.expired",
      created: 1,
      data: {
        object: {
          id: "cs_test_expired",
          metadata: { app: "shop", orderId: "22222222-2222-4222-8222-222222222222" },
        },
      },
    } as unknown as Stripe.Event;
    expect(parseCheckoutSessionExpired(event)).toEqual({
      eventId: "evt_3",
      orderId: "22222222-2222-4222-8222-222222222222",
      sessionId: "cs_test_expired",
    });
  });

  it("detects shop-owned payment intent metadata", () => {
    expect(isShopOwnedPaymentIntentMetadata({ app: "shop" })).toBe(true);
    expect(isShopOwnedPaymentIntentMetadata({ app: "bid" })).toBe(false);
    expect(isShopOwnedPaymentIntentMetadata(undefined)).toBe(false);
  });

  it("parses charge.refunded", () => {
    const event = {
      id: "evt_refund",
      type: "charge.refunded",
      data: {
        object: {
          payment_intent: "pi_shop",
          amount_refunded: 500,
          refunds: { data: [{ id: "re_1", amount: 500, status: "succeeded" }] },
        },
      },
    } as unknown as Stripe.Event;
    expect(parseChargeRefunded(event)).toMatchObject({
      eventId: "evt_refund",
      stripeRefundId: "re_1",
      paymentIntentId: "pi_shop",
      amountPence: 500,
      status: "succeeded",
    });
  });

  it("parses charge.dispute.created", () => {
    const event = {
      id: "evt_disp",
      type: "charge.dispute.created",
      data: {
        object: {
          id: "dp_1",
          payment_intent: "pi_shop",
          amount: 1200,
          status: "needs_response",
        },
      },
    } as unknown as Stripe.Event;
    expect(parseDisputeEvent(event)).toMatchObject({
      stripeDisputeId: "dp_1",
      paymentIntentId: "pi_shop",
      status: "opened",
    });
  });

  describe("parseDisputeEvent statuses", () => {
    function disputeEvent(type: string, status: string): Stripe.Event {
      return {
        id: "evt_status",
        type,
        data: { object: { id: "dp_s", payment_intent: "pi_shop", amount: 900, status } },
      } as unknown as Stripe.Event;
    }

    it.each([
      ["charge.dispute.created", "warning_needs_response"],
      ["charge.dispute.updated", "warning_under_review"],
      ["charge.dispute.created", "needs_response"],
      ["charge.dispute.updated", "under_review"],
    ])("keeps %s with status %s open without an outcome", (type, status) => {
      const parsed = parseDisputeEvent(disputeEvent(type, status));
      expect(parsed?.status).toBe("opened");
      expect(parsed?.outcome).toBeUndefined();
    });

    it.each([
      ["won", "won"],
      ["lost", "lost"],
      ["warning_closed", "withdrawn"],
      ["prevented", "review"],
      ["charge_refunded", "review"],
      ["some_future_status", "review"],
    ])("closes a %s dispute with outcome %s", (status, outcome) => {
      const parsed = parseDisputeEvent(disputeEvent("charge.dispute.closed", status));
      expect(parsed).toMatchObject({ status: "closed", outcome });
    });

    it("never reads an unknown status on an open event as a closing", () => {
      expect(
        parseDisputeEvent(disputeEvent("charge.dispute.updated", "some_future_status")),
      ).toMatchObject({
        status: "opened",
      });
    });

    it("treats a terminal status on an updated event as closed", () => {
      expect(
        parseDisputeEvent(disputeEvent("charge.dispute.updated", "warning_closed")),
      ).toMatchObject({
        status: "closed",
        outcome: "withdrawn",
      });
    });
  });

  it("parses refund.created with shop_refund_id metadata", () => {
    const shopRefundId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const event = {
      id: "evt_refund_created",
      type: "refund.created",
      data: {
        object: {
          id: "re_shop_phase2",
          payment_intent: "pi_shop_owned",
          amount: 1500,
          status: "succeeded",
          metadata: { shop_refund_id: shopRefundId },
        },
      },
    } as unknown as Stripe.Event;
    expect(parseStripeRefundEvent(event)).toEqual({
      eventId: "evt_refund_created",
      stripeRefundId: "re_shop_phase2",
      paymentIntentId: "pi_shop_owned",
      amountPence: 1500,
      status: "succeeded",
      shopRefundId,
      source: "refund.created",
    });
  });

  it("reads the send generation from the refund metadata, and ignores a missing, zero or invalid one", () => {
    const refundEvent = (metadata: Record<string, string>) =>
      ({
        id: "evt_refund_generation",
        type: "refund.updated",
        data: {
          object: {
            id: "re_shop_gen",
            payment_intent: "pi_shop_owned",
            amount: 1500,
            status: "failed",
            metadata: { shop_refund_id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", ...metadata },
          },
        },
      }) as unknown as Stripe.Event;
    expect(
      parseStripeRefundEvent(refundEvent({ shop_refund_generation: "1" }))?.shopRefundGeneration,
    ).toBe(1);
    for (const value of ["0", "-1", "1.5", "abc", ""]) {
      expect(
        parseStripeRefundEvent(refundEvent({ shop_refund_generation: value })),
      ).not.toHaveProperty("shopRefundGeneration");
    }
    expect(parseStripeRefundEvent(refundEvent({}))).not.toHaveProperty("shopRefundGeneration");
  });

  it("returns null for refund.created without payment intent", () => {
    const event = {
      id: "evt_refund_orphan",
      type: "refund.created",
      data: {
        object: {
          id: "re_orphan",
          amount: 100,
          status: "pending",
          metadata: { shop_refund_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
        },
      },
    } as unknown as Stripe.Event;
    expect(parseStripeRefundEvent(event)).toBeNull();
  });

  it("ignores legacy shop sessions without app metadata", () => {
    const event = {
      id: "evt_legacy",
      type: "checkout.session.completed",
      created: 1,
      data: {
        object: {
          id: "cs_legacy",
          metadata: { orderId: "11111111-1111-4111-8111-111111111111" },
          amount_total: 4200,
          currency: "gbp",
          payment_status: "paid",
        },
      },
    } as unknown as Stripe.Event;
    expect(parseCheckoutSessionCompleted(event)).toBeNull();
  });

  describe("an original's Payment Link session", () => {
    const SALE = "22222222-2222-4222-8222-222222222222";
    const linkEvent = (session: Record<string, unknown>, type = "checkout.session.completed") =>
      ({
        id: "evt_link",
        type,
        created: 1_700_000_000,
        data: {
          object: {
            id: "cs_link",
            metadata: { app: "shop_original", shop_original_sale_id: SALE },
            payment_link: "plink_1",
            payment_intent: "pi_link",
            amount_total: 125000,
            currency: "gbp",
            payment_status: "paid",
            ...session,
          },
        },
      }) as unknown as Stripe.Event;

    it("reads a paid session with what Stripe took and the payment that took it", () => {
      expect(parseOriginalSalePaymentLinkPaid(linkEvent({}))).toEqual({
        eventId: "evt_link",
        originalSaleId: SALE,
        paymentLinkId: "plink_1",
        checkoutSessionId: "cs_link",
        paymentIntentId: "pi_link",
        amountPence: 125000,
        currency: "gbp",
        paidAt: new Date(1_700_000_000 * 1000),
      });
      expect(
        parseOriginalSalePaymentLinkPaid(linkEvent({}, "checkout.session.async_payment_succeeded")),
      ).toMatchObject({ checkoutSessionId: "cs_link" });
    });

    it("never reads an unpaid session (an async method still clearing) as paid", () => {
      expect(parseOriginalSalePaymentLinkPaid(linkEvent({ payment_status: "unpaid" }))).toBeNull();
    });

    it("refuses a sale id that is not a UUID, a session with no link, and a Shop order's", () => {
      expect(
        parseOriginalSalePaymentLinkPaid(
          linkEvent({ metadata: { app: "shop_original", shop_original_sale_id: "1 or 1=1" } }),
        ),
      ).toBeNull();
      expect(parseOriginalSalePaymentLinkPaid(linkEvent({ payment_link: null }))).toBeNull();
      expect(
        parseOriginalSalePaymentLinkPaid(linkEvent({ metadata: { app: "shop", orderId: SALE } })),
      ).toBeNull();
    });
  });
});
