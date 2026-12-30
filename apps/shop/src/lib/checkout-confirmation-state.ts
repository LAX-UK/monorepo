import type { CheckoutReturn } from "@/lib/checkout/checkout-return";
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
      /** True when the window has closed but a late paid notice may still arrive: poll slowly. */
      slowPoll: boolean;
      /**
       * True when the shopper came back without finishing the bank check and the order is still
       * open: the page is the payment step with a warning, not "processing" and not a thank-you.
       */
      bankCheckUnfinished: boolean;
    };

/** A paid notice can land after the window closes; keep treating the order as processing for this long. */
export const CHECKOUT_EXPIRY_GRACE_MS = 5 * 60 * 1000;

const EXPIRED_CHECKOUT_MESSAGE =
  "The checkout session expired and reserved editions were released. You can place a new order from your basket.";

const LAPSED_CHECKOUT_MESSAGE =
  "The payment window has closed. If you were charged, your order will appear here and in your orders. If not, you can place a new order from your basket.";

/** Whole milliseconds past the payment window, or null when the order is not an open, timed one. */
function msPastExpiry(order: OrderSummary, now: Date): number | null {
  if (order.status !== "pending_payment" || !order.checkoutExpiresAt) return null;
  const expires = Date.parse(order.checkoutExpiresAt);
  if (Number.isNaN(expires)) return null;
  return now.getTime() - expires;
}

export function resolveCheckoutConfirmationView(input: {
  orderId: string | undefined;
  orderResult: ShopFetchResult<OrderSummary>;
  now?: Date;
  checkoutReturn?: CheckoutReturn;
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

  const past = msPastExpiry(order, input.now ?? new Date());
  if (past !== null && past > CHECKOUT_EXPIRY_GRACE_MS) {
    // The window and the grace period have both closed. Keep a slow check for a late paid notice.
    return {
      kind: "order",
      order,
      heading: "Checkout expired",
      statusMessage: LAPSED_CHECKOUT_MESSAGE,
      processing: false,
      retryPayment: true,
      slowPoll: true,
      bankCheckUnfinished: false,
    };
  }

  switch (order.status) {
    case "pending_payment":
      if (input.checkoutReturn?.kind === "abandoned_bank_check") {
        // Not paid and not processing: the order and its hold stay, and the shopper pays again.
        return {
          kind: "order",
          order,
          heading: "Payment not finished",
          statusMessage: null,
          processing: false,
          retryPayment: false,
          slowPoll: false,
          bankCheckUnfinished: true,
        };
      }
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
      statusMessage = EXPIRED_CHECKOUT_MESSAGE;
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

  return {
    kind: "order",
    order,
    heading,
    statusMessage,
    processing,
    retryPayment,
    slowPoll: false,
    bankCheckUnfinished: false,
  };
}
