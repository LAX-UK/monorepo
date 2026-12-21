import { describe, expect, it } from "vitest";
import { parseRefundRequestFlags } from "./shop-ops-refund-flags.js";

const args =
  (values: Record<string, string>) =>
  (flag: string): string | undefined =>
    values[flag];

describe("shop-ops refund request flags", () => {
  it("reads nothing when neither flag is given", () => {
    expect(parseRefundRequestFlags(args({}))).toEqual({});
  });

  it("reads a delivery refund and a goodwill reason", () => {
    expect(parseRefundRequestFlags(args({ "--purpose": "delivery" }))).toEqual({
      purpose: "delivery",
    });
    expect(parseRefundRequestFlags(args({ "--refund-reason": " goodwill " }))).toEqual({
      reason: "goodwill",
    });
    expect(
      parseRefundRequestFlags(
        args({ "--purpose": "delivery", "--refund-reason": "damaged_in_transit" }),
      ),
    ).toEqual({ purpose: "delivery", reason: "damaged_in_transit" });
  });

  it("does not mistake the operator's --reason for the refund's reason", () => {
    expect(parseRefundRequestFlags(args({ "--reason": "goodwill" }))).toEqual({});
  });

  it("refuses a purpose or reason that is not listed, and names the choices", () => {
    expect(() => parseRefundRequestFlags(args({ "--purpose": "postage" }))).toThrow(
      "--purpose must be one of: delivery",
    );
    expect(() => parseRefundRequestFlags(args({ "--refund-reason": "whim" }))).toThrow(
      /--refund-reason must be one of: customer_request, .*goodwill, other/,
    );
    expect(() => parseRefundRequestFlags(args({ "--purpose": "" }))).toThrow(/--purpose/);
  });
});
