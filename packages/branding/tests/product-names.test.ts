import { describe, expect, it } from "vitest";
import { LAX_FAMILY_ORDER, LAX_PRODUCT_NAMES } from "../src/product-names.js";

describe("LAX product names", () => {
  it("names every product in lower case, as plain words", () => {
    expect(LAX_PRODUCT_NAMES).toEqual({
      bid: "lax bid",
      shop: "lax shop",
      art: "lax art",
      account: "lax account",
    });
  });

  it("never writes a product as a domain name", () => {
    for (const name of Object.values(LAX_PRODUCT_NAMES)) {
      expect(name).not.toContain(".");
      expect(name).toBe(name.toLowerCase());
    }
  });

  it("shows the family in one order: art, shop, bid, then the shared account", () => {
    expect(LAX_FAMILY_ORDER.map((id) => LAX_PRODUCT_NAMES[id])).toEqual([
      "lax art",
      "lax shop",
      "lax bid",
      "lax account",
    ]);
  });
});
