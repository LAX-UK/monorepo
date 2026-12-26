import { describe, expect, it } from "vitest";
import { offeredHostedProducts } from "./offered-hosted-products.js";

describe("offeredHostedProducts", () => {
  it("offers only lax bid where only bid is run (prod)", () => {
    expect(offeredHostedProducts(["bid"])).toEqual(["bid"]);
  });

  it("offers every product where shop is run too (test)", () => {
    expect(offeredHostedProducts(["bid", "shop"])).toEqual(["bid", "shop", "art"]);
  });

  it("offers every product when the setting is unset (local development)", () => {
    expect(offeredHostedProducts(undefined)).toEqual(["bid", "shop", "art"]);
  });
});
