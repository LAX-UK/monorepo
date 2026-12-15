import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchShopBasket = vi.fn();
vi.mock("@/lib/shop-commerce.server", () => ({ fetchShopBasket }));

const data = (basketId: string, changed: boolean) => ({
  basketId,
  lines: [
    {
      lineId: "l1",
      artworkTitle: "Warm Basket",
      productTitle: null,
      unitPricePence: 12000,
      priceChanged: changed,
      previousUnitPricePence: changed ? 12000 : null,
      currentUnitPricePence: changed ? 13500 : null,
    },
  ],
});

beforeEach(() => fetchShopBasket.mockReset());

describe("recheckCheckoutPrices", () => {
  it("returns the changed lines of this basket", async () => {
    fetchShopBasket.mockResolvedValue({ status: "ok", data: data("b1", true) });
    const { recheckCheckoutPrices } = await import("./checkout-price-recheck.server");
    expect(await recheckCheckoutPrices("b1")).toEqual([
      { lineId: "l1", title: "Warm Basket", previous: "£120.00", current: "£135.00" },
    ]);
  });

  it("returns nothing when prices match, the basket is another, or it cannot be read", async () => {
    const { recheckCheckoutPrices } = await import("./checkout-price-recheck.server");
    fetchShopBasket.mockResolvedValue({ status: "ok", data: data("b1", false) });
    expect(await recheckCheckoutPrices("b1")).toEqual([]);
    fetchShopBasket.mockResolvedValue({ status: "ok", data: data("b2", true) });
    expect(await recheckCheckoutPrices("b1")).toEqual([]);
    fetchShopBasket.mockResolvedValue({ status: "failed" });
    expect(await recheckCheckoutPrices("b1")).toEqual([]);
  });
});
