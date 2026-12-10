import { describe, expect, it } from "vitest";
import {
  LAX_FAMILY_ORDER,
  LAX_PRODUCT_FORMER_NAMES,
  LAX_PRODUCT_NAMES,
  splitProductNames,
} from "../src/product-names.js";

describe("splitProductNames", () => {
  it("finds each full product name and keeps the text around it", () => {
    const segments = splitProductNames("Sign in to lax shop, then lax bid.");
    expect(segments.map((s) => s.text).join("")).toBe("Sign in to lax shop, then lax bid.");
    expect(segments.filter((s) => s.kind === "product").map((s) => s.text)).toEqual([
      "lax shop",
      "lax bid",
    ]);
  });

  it("does not match a name followed by admin", () => {
    expect(splitProductNames("Ask a lax shop admin or a lax bid admin.")).toEqual([
      { kind: "text", text: "Ask a lax shop admin or a lax bid admin." },
    ]);
  });

  it("leaves bare words alone", () => {
    expect(splitProductNames("Bid on art")).toEqual([{ kind: "text", text: "Bid on art" }]);
  });
});

describe("LAX_PRODUCT_FORMER_NAMES", () => {
  it("has an entry for every product", () => {
    expect(Object.keys(LAX_PRODUCT_FORMER_NAMES).sort()).toEqual(
      Object.keys(LAX_PRODUCT_NAMES).sort(),
    );
  });
});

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
