import { describe, expect, it, vi } from "vitest";
import { StripeShopChargeCheck } from "./shop-charge-check.js";

describe("StripeShopChargeCheck", () => {
  it("does not call a payment without a Shop marker the Shop's", async () => {
    const check = new StripeShopChargeCheck(async () => ({ metadata: { paymentId: "pay_1" } }));
    expect(await check.isShopPayment("pi_1")).toBe(false);
  });

  it("does not ask Stripe about a charge with no PaymentIntent", async () => {
    const retrieve = vi.fn();
    expect(await new StripeShopChargeCheck(retrieve).isShopPayment(null)).toBe(false);
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("keeps the dispute with Bid when Stripe cannot be asked", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const check = new StripeShopChargeCheck(async () => {
      throw new Error("unavailable");
    });
    expect(await check.isShopPayment("pi_1")).toBe(false);
  });
});
