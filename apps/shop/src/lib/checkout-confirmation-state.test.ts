import {
  CHECKOUT_EXPIRY_GRACE_MS,
  resolveCheckoutConfirmationView,
} from "@/lib/checkout-confirmation-state";
import type { OrderSummary } from "@auction/shop-contracts";
import { describe, expect, it } from "vitest";

const paidOrder: OrderSummary = {
  orderId: "550e8400-e29b-41d4-a716-446655440001",
  status: "paid",
  fulfilment: "uk_insured_delivery",
  merchandiseSubtotalPence: 12_000,
  fulfilmentSurchargePence: 0,
  totalPence: 12_000,
  createdAt: "2026-01-01T00:00:00.000Z",
  paidAt: "2026-01-01T00:01:00.000Z",
  deliveryAddress: null,
  lines: [],
};

describe("resolveCheckoutConfirmationView", () => {
  it("handles missing order id", () => {
    expect(
      resolveCheckoutConfirmationView({ orderId: undefined, orderResult: { status: "empty" } }),
    ).toEqual({ kind: "missing_order_id" });
  });

  it("maps unauthorized and failed reads", () => {
    expect(
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: { status: "unauthorized" },
      }),
    ).toEqual({ kind: "unauthorized" });
    expect(
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: { status: "failed" },
      }),
    ).toEqual({ kind: "load_failed" });
  });

  it("maps empty order fetch to not found", () => {
    expect(
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: { status: "empty" },
      }),
    ).toEqual({ kind: "not_found" });
  });

  it("maps paid, pending, cancelled, and expired orders", () => {
    expect(
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: { status: "ok", data: paidOrder },
      }),
    ).toMatchObject({ kind: "order", heading: "Thank you" });

    expect(
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: {
          status: "ok",
          data: { ...paidOrder, status: "pending_payment" },
        },
      }),
    ).toMatchObject({ kind: "order", heading: "Payment processing" });

    expect(
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: {
          status: "ok",
          data: { ...paidOrder, status: "cancelled" },
        },
      }),
    ).toMatchObject({ kind: "order", heading: "Order cancelled" });

    expect(
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: {
          status: "ok",
          data: { ...paidOrder, status: "expired" },
        },
      }),
    ).toMatchObject({ kind: "order", heading: "Checkout expired" });

    expect(
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: {
          status: "ok",
          data: { ...paidOrder, status: "payment_failed" },
        },
      }),
    ).toMatchObject({ kind: "order", heading: "Payment could not be completed" });

    expect(
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: {
          status: "ok",
          data: { ...paidOrder, status: "refunded" },
        },
      }),
    ).toMatchObject({ kind: "order", heading: "Order refunded" });

    expect(
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: {
          status: "ok",
          data: { ...paidOrder, status: "partially_refunded" },
        },
      }),
    ).toMatchObject({ kind: "order", heading: "Order partly refunded" });
  });
  describe("payment outcome on return from the payment page", () => {
    const now = new Date("2026-01-01T12:00:00.000Z");
    const view = (data: Partial<OrderSummary>) =>
      resolveCheckoutConfirmationView({
        orderId: "ord-1",
        orderResult: { status: "ok", data: { ...paidOrder, ...data } },
        now,
      });

    it("keeps processing while the payment window is open", () => {
      expect(
        view({ status: "pending_payment", checkoutExpiresAt: "2026-01-01T12:30:00.000Z" }),
      ).toMatchObject({ heading: "Payment processing", processing: true, retryPayment: false });
    });

    it("keeps processing when the order has no recorded window", () => {
      expect(view({ status: "pending_payment" })).toMatchObject({ processing: true });
    });

    it("keeps processing just after the window closes, for a late paid notice", () => {
      expect(
        view({ status: "pending_payment", checkoutExpiresAt: "2026-01-01T11:59:59.000Z" }),
      ).toMatchObject({
        heading: "Payment processing",
        processing: true,
        retryPayment: false,
        slowPoll: false,
      });
      const edge = new Date(now.getTime() - CHECKOUT_EXPIRY_GRACE_MS).toISOString();
      expect(view({ status: "pending_payment", checkoutExpiresAt: edge })).toMatchObject({
        processing: true,
      });
    });

    it("shows the paid order when the paid notice lands after the window closed", () => {
      expect(
        view({
          status: "paid",
          checkoutExpiresAt: "2026-01-01T11:59:59.000Z",
        }),
      ).toMatchObject({ heading: "Thank you", processing: false, slowPoll: false });
    });

    it("shows the lapsed state after the grace period, with a slow check and no release claim", () => {
      const lapsed = view({
        status: "pending_payment",
        checkoutExpiresAt: new Date(now.getTime() - CHECKOUT_EXPIRY_GRACE_MS - 1000).toISOString(),
      });
      expect(lapsed).toMatchObject({
        heading: "Checkout expired",
        processing: false,
        retryPayment: true,
        slowPoll: true,
      });
      if (lapsed.kind !== "order") throw new Error("expected order view");
      expect(lapsed.statusMessage).toMatch(/if you were charged, your order will appear here/i);
      expect(lapsed.statusMessage).not.toMatch(/released/i);
    });

    it("offers a retry for a failed payment", () => {
      expect(view({ status: "payment_failed" })).toMatchObject({
        processing: false,
        retryPayment: true,
      });
    });

    it("offers a retry for an abandoned or expired checkout", () => {
      expect(view({ status: "cancelled" })).toMatchObject({
        processing: false,
        retryPayment: true,
      });
      expect(view({ status: "expired" })).toMatchObject({ processing: false, retryPayment: true });
    });

    it("offers no retry once paid", () => {
      expect(view({ status: "paid" })).toMatchObject({ processing: false, retryPayment: false });
    });
  });

  describe("an unfinished bank check on the way back", () => {
    const abandoned = { kind: "abandoned_bank_check" } as const;
    const returned = (order: Partial<OrderSummary>, checkoutReturn = abandoned) =>
      resolveCheckoutConfirmationView({
        orderId: paidOrder.orderId,
        orderResult: { status: "ok", data: { ...paidOrder, paidAt: null, ...order } },
        checkoutReturn,
      });

    it("keeps an open order unpaid, not processing, and flags the warning", () => {
      expect(returned({ status: "pending_payment" })).toMatchObject({
        kind: "order",
        heading: "Payment not finished",
        bankCheckUnfinished: true,
        processing: false,
        retryPayment: false,
        slowPoll: false,
        statusMessage: null,
        order: { status: "pending_payment", paidAt: null },
      });
    });

    it("never turns the return into a paid order", () => {
      const result = returned({ status: "pending_payment" });
      expect(result).toMatchObject({ order: { status: "pending_payment" } });
      expect(result).not.toMatchObject({ heading: "Thank you" });
    });

    it("lets a real paid notice win over the address bar", () => {
      expect(returned({ status: "paid", paidAt: paidOrder.paidAt })).toMatchObject({
        heading: "Thank you",
        bankCheckUnfinished: false,
      });
    });

    it("leaves a cancelled or expired order on its own message", () => {
      expect(returned({ status: "cancelled" })).toMatchObject({
        heading: "Order cancelled",
        bankCheckUnfinished: false,
      });
      expect(returned({ status: "expired" })).toMatchObject({
        heading: "Checkout expired",
        bankCheckUnfinished: false,
      });
    });

    it("hands a lapsed window to the slow check for a late paid notice", () => {
      const result = resolveCheckoutConfirmationView({
        orderId: paidOrder.orderId,
        orderResult: {
          status: "ok",
          data: {
            ...paidOrder,
            status: "pending_payment",
            paidAt: null,
            checkoutExpiresAt: "2026-01-01T12:00:00.000Z",
          },
        },
        now: new Date("2026-01-01T13:00:00.000Z"),
        checkoutReturn: abandoned,
      });
      expect(result).toMatchObject({ slowPoll: true, bankCheckUnfinished: false });
    });

    it("keeps the usual processing view when the return says nothing", () => {
      expect(returned({ status: "pending_payment" }, { kind: "none" } as never)).toMatchObject({
        processing: true,
        bankCheckUnfinished: false,
      });
    });
  });
});
