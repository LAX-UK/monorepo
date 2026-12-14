import { DEVICE_LIST_PRODUCTS } from "@auction/identity-contracts";
import { describe, expect, it } from "vitest";
import { deviceProductNames } from "./device-product-names.js";

describe("deviceProductNames", () => {
  it("names the public products in the fixed order whatever order they were used in", () => {
    expect(deviceProductNames(["lax-art-web", "lax-bid-web", "lax-account-web"])).toEqual([
      "lax account",
      "lax bid",
      "lax art",
    ]);
  });

  it("leaves out staff and mobile clients and unknown ids", () => {
    expect(deviceProductNames(["lax-shop-admin", "ws-mobile", "other"])).toEqual([]);
  });

  it("names every public product as the contract's device list does", () => {
    const everyClient = DEVICE_LIST_PRODUCTS.map((product) => product.clientId);
    expect(deviceProductNames(everyClient)).toEqual(
      DEVICE_LIST_PRODUCTS.map((product) => product.name),
    );
  });
});
