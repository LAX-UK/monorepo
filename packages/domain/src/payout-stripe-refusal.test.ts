import { describe, expect, it } from "vitest";
import { isBalanceInsufficient, isDefiniteStripeRefusal } from "./payout-stripe-refusal.js";

describe("isDefiniteStripeRefusal", () => {
  it("is definite for an invalid request, whatever its status or code", () => {
    expect(isDefiniteStripeRefusal({ type: "StripeInvalidRequestError" })).toBe(true);
    expect(isDefiniteStripeRefusal({ type: "StripeInvalidRequestError", statusCode: 400 })).toBe(
      true,
    );
  });

  it("is definite for other client errors", () => {
    expect(isDefiniteStripeRefusal({ type: "StripePermissionError", statusCode: 403 })).toBe(true);
    expect(isDefiniteStripeRefusal({ type: "StripeAuthenticationError", statusCode: 401 })).toBe(
      true,
    );
  });

  it.each([408, 409, 429])("is not definite at status %s", (statusCode) => {
    expect(isDefiniteStripeRefusal({ type: "StripeAPIError", statusCode })).toBe(false);
  });

  it("is not definite for a key already in use, whatever type or status it carries", () => {
    expect(
      isDefiniteStripeRefusal({
        type: "StripeInvalidRequestError",
        code: "idempotency_key_in_use",
        statusCode: 400,
      }),
    ).toBe(false);
    expect(
      isDefiniteStripeRefusal({
        type: "StripeInvalidRequestError",
        code: "idempotency_key_in_use",
      }),
    ).toBe(false);
  });

  it.each([408, 409, 429])(
    "is not definite at status %s even for an invalid request",
    (statusCode) => {
      expect(isDefiniteStripeRefusal({ type: "StripeInvalidRequestError", statusCode })).toBe(
        false,
      );
    },
  );

  it("is not definite for a key clash even though it carries a 400", () => {
    expect(isDefiniteStripeRefusal({ type: "StripeIdempotencyError", statusCode: 400 })).toBe(
      false,
    );
  });

  it.each([
    { type: "StripeConnectionError" },
    { type: "StripeAPIError", statusCode: 500 },
    { type: "StripeAPIError", statusCode: 503 },
    new Error("socket hang up"),
    null,
    undefined,
    "boom",
  ])("is not definite for %j", (error) => {
    expect(isDefiniteStripeRefusal(error)).toBe(false);
  });
});

describe("isBalanceInsufficient", () => {
  it("matches the code only", () => {
    expect(isBalanceInsufficient({ code: "balance_insufficient" })).toBe(true);
    expect(isBalanceInsufficient({ message: "balance_insufficient" })).toBe(false);
    expect(isBalanceInsufficient(undefined)).toBe(false);
  });
});
