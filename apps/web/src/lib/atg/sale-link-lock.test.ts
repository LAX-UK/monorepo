import { describe, expect, it } from "vitest";
import { saleLinkLockReason } from "./sale-link-lock";

describe("saleLinkLockReason", () => {
  it("is null for a sale ATG runs", () => {
    expect(saleLinkLockReason({ sellingPlatform: "atg", saleCancelled: false })).toBeNull();
  });
  it("names a cancelled sale first", () => {
    expect(saleLinkLockReason({ sellingPlatform: "atg", saleCancelled: true })).toMatch(
      /cancelled/,
    );
  });
  it("locks a sale lax.bid runs", () => {
    expect(saleLinkLockReason({ sellingPlatform: "lax", saleCancelled: false })).toMatch(
      /lax\.bid/,
    );
  });
});
