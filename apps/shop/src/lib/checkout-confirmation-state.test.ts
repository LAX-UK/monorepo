import { resolveCheckoutConfirmationView } from "@/lib/checkout-confirmation-state";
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

    it("treats a lapsed payment window as expired, not processing", () => {
      expect(
        view({ status: "pending_payment", checkoutExpiresAt: "2026-01-01T11:59:59.000Z" }),
      ).toMatchObject({
        heading: "Checkout expired",
        processing: false,
        retryPayment: true,
      });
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
});
