import { describe, expect, it } from "vitest";
import { productCopyHrefs } from "./product-copy-hrefs";

describe("productCopyHrefs", () => {
  it("maps each family link to its product and leaves a missing product out", () => {
    const hrefs = productCopyHrefs([
      { id: "art", label: "lax art", href: "https://lax.art", current: true },
      { id: "shop", label: "lax shop", href: "https://shop.lax.art", current: false },
      {
        id: "account",
        label: "lax account",
        href: "https://account.lax.bid/account",
        current: false,
      },
    ]);
    expect(hrefs).toEqual({
      art: "https://lax.art",
      shop: "https://shop.lax.art",
      account: "https://account.lax.bid/account",
    });
    expect(hrefs.bid).toBeUndefined();
  });
});
