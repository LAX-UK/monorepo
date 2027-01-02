import { isShopStripePaymentApp } from "@auction/types";
import type Stripe from "stripe";
import { executeWithStripeRetries } from "../../lib/stripe-retries.js";
import { recordMoneyPathEvent } from "../../middleware/metrics.js";

/** Tells whether a disputed payment was taken by lax shop or lax art, not by Bid. */
export interface IShopChargeCheck {
  isShopPayment(paymentIntentId: string | null): Promise<boolean>;
}

/**
 * Reads the `metadata.app` the Shop puts on its PaymentIntents. A payment Stripe cannot be asked
 * about is not treated as the Shop's, so the dispute still reaches Bid's finance team.
 */
export class StripeShopChargeCheck implements IShopChargeCheck {
  constructor(
    private readonly retrievePaymentIntent: (
      paymentIntentId: string,
    ) => Promise<Pick<Stripe.PaymentIntent, "metadata">>,
  ) {}

  async isShopPayment(paymentIntentId: string | null): Promise<boolean> {
    if (!paymentIntentId) return false;
    try {
      const intent = await executeWithStripeRetries(() =>
        this.retrievePaymentIntent(paymentIntentId),
      );
      return isShopStripePaymentApp(intent.metadata?.app);
    } catch (e) {
      recordMoneyPathEvent("dispute_shop_charge_lookup_failed");
      console.error(
        JSON.stringify({
          msg: "dispute_shop_charge_lookup_failed",
          paymentIntentId,
          error: e instanceof Error ? e.message : String(e),
        }),
      );
      return false;
    }
  }
}
