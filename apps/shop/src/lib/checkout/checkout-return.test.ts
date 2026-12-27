import { parseCheckoutReturn } from "@/lib/checkout/checkout-return";
import { describe, expect, it } from "vitest";

describe("parseCheckoutReturn", () => {
  it.each(["failed", "canceled", "FAILED", " canceled "])(
    "reads redirect_status %j as an unfinished bank check",
    (redirect_status) => {
      expect(parseCheckoutReturn({ redirect_status })).toEqual({ kind: "abandoned_bank_check" });
    },
  );

  it.each(["requires_action", "requires_payment_method"])(
    "reads a PaymentIntent left in %s as an unfinished bank check",
    (payment_intent_status) => {
      expect(parseCheckoutReturn({ payment_intent_status })).toEqual({
        kind: "abandoned_bank_check",
      });
    },
  );

  it("uses the first value when a parameter repeats", () => {
    expect(parseCheckoutReturn({ redirect_status: ["canceled", "succeeded"] })).toEqual({
      kind: "abandoned_bank_check",
    });
  });

  it.each([undefined, "", "succeeded", "pending", "processing", "nonsense"])(
    "does not treat redirect_status %j as abandoned",
    (redirect_status) => {
      expect(parseCheckoutReturn({ redirect_status })).toEqual({ kind: "none" });
    },
  );

  it("ignores a PaymentIntent status that is not waiting on the shopper", () => {
    expect(parseCheckoutReturn({ payment_intent_status: "succeeded" })).toEqual({ kind: "none" });
  });
});
