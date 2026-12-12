import type { ShopFetchResult } from "@/lib/shop-fetch-result";
import type { OrderSummary } from "@auction/shop-contracts";

export type CheckoutConfirmationView =
  | { kind: "missing_order_id" }
  | { kind: "unauthorized" }
  | { kind: "load_failed" }
  | { kind: "not_found" }
  | {
      kind: "order";
      order: OrderSummary;
      heading: string;
      statusMessage: string | null;
      /** True only while the payment provider can still settle the order: poll, say "processing". */
      processing: boolean;
      /** True when payment did not complete and the shopper can try again from the basket. */
      retryPayment: boolean;
    };

const LAPSED_CHECKOUT_MESSAGE =
  "The checkout session expired and reserved editions were released. You can place a new order from your basket.";

/** An unpaid order whose payment window has closed will not be settled by the provider any more. */
function checkoutLapsed(order: OrderSummary, now: Date): boolean {
  if (order.status !== "pending_payment" || !order.checkoutExpiresAt) return false;
  return Date.parse(order.checkoutExpiresAt) <= now.getTime();
}

export function resolveCheckoutConfirmationView(input: {
  orderId: string | undefined;
  orderResult: ShopFetchResult<OrderSummary>;
  now?: Date;
}): CheckoutConfirmationView {
  if (!input.orderId) {
    return { kind: "missing_order_id" };
  }
  if (input.orderResult.status === "unauthorized") {
    return { kind: "unauthorized" };
  }
  if (input.orderResult.status === "failed") {
    return { kind: "load_failed" };
  }
  if (input.orderResult.status === "empty") {
    return { kind: "not_found" };
  }

  const order = input.orderResult.data;
  let heading = "Order status";
  let statusMessage: string | null = null;
  let processing = false;
  let retryPayment = false;

  if (checkoutLapsed(order, input.now ?? new Date())) {
    // Never "processing" once the payment window has closed, even if the expiry notice is late.
    return {
      kind: "order",
      order,
      heading: "Checkout expired",
      statusMessage: LAPSED_CHECKOUT_MESSAGE,
      processing: false,
      retryPayment: true,
    };
  }

  switch (order.status) {
    case "pending_payment":
      processing = true;
      heading = "Payment processing";
      statusMessage =
        "We are confirming your payment. This page updates when your order is marked paid. If your card was declined, return to your basket to try again.";
      break;
    case "paid":
      heading = "Thank you";
      statusMessage = "Your payment was received. We will email fulfilment updates shortly.";
      break;
    case "cancelled":
      retryPayment = true;
      heading = "Order cancelled";
      statusMessage = "This order was cancelled before payment completed.";
      break;
    case "expired":
      retryPayment = true;
      heading = "Checkout expired";
      statusMessage = LAPSED_CHECKOUT_MESSAGE;
      break;
    case "payment_failed":
      retryPayment = true;
      heading = "Payment could not be completed";
      statusMessage =
        "Your payment did not go through and any reserved editions were released. Return to your basket to try again.";
      break;
    case "partially_refunded":
      heading = "Order partly refunded";
      statusMessage =
        "Part of this order has been refunded to your original payment method. Refunds usually reach your account within 5 to 10 working days.";
      break;
    case "refunded":
      heading = "Order refunded";
      statusMessage =
        "This order has been refunded to your original payment method. Refunds usually reach your account within 5 to 10 working days.";
      break;
  }

  return { kind: "order", order, heading, statusMessage, processing, retryPayment };
}
