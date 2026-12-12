import {
  checkoutPriceChangeText,
  checkoutPriceChanges,
} from "@/lib/checkout/checkout-price-recheck";
import type { BasketLine, BasketView } from "@auction/shop-contracts";
import { describe, expect, it } from "vitest";

function line(overrides: Partial<BasketLine> = {}): BasketLine {
  return {
    lineId: "00000000-0000-4000-8000-000000000001",
    artworkSlug: "warm-basket",
    artworkTitle: "Warm Basket",
    productVariantId: null,
    productSlug: null,
    productTitle: null,
    variantSku: null,
    unitPricePence: 12000,
    quantity: 1,
    soldOut: false,
    priceChanged: false,
    outOfStock: false,
    imageUrl: null,
    ...overrides,
  };
}

const basketOf = (...lines: BasketLine[]): BasketView => ({
  basketId: "00000000-0000-4000-8000-000000000990",
  lines,
  merchandiseSubtotalPence: 0,
  expiresAt: "2026-12-01T00:00:00.000Z",
});

describe("checkoutPriceChanges", () => {
  it("is empty when no price moved", () => {
    expect(checkoutPriceChanges(basketOf(line()))).toEqual([]);
  });

  it("names each changed line with the old and the new price", () => {
    const changes = checkoutPriceChanges(
      basketOf(
        line({ priceChanged: true, previousUnitPricePence: 12000, currentUnitPricePence: 13500 }),
        line({ lineId: "00000000-0000-4000-8000-000000000002", artworkTitle: "Other" }),
        line({
          lineId: "00000000-0000-4000-8000-000000000003",
          productTitle: "Tote bag",
          priceChanged: true,
          previousUnitPricePence: 2500,
          currentUnitPricePence: 2000,
        }),
      ),
    );
    expect(changes).toEqual([
      {
        lineId: "00000000-0000-4000-8000-000000000001",
        title: "Warm Basket",
        previous: "£120.00",
        current: "£135.00",
      },
      {
        lineId: "00000000-0000-4000-8000-000000000003",
        title: "Tote bag",
        previous: "£25.00",
        current: "£20.00",
      },
    ]);
    expect(checkoutPriceChangeText(changes[0] as (typeof changes)[number])).toBe(
      "Was £120.00, now £135.00.",
    );
  });

  it("falls back to the stamped price when an older API omits the previous one", () => {
    const [change] = checkoutPriceChanges(
      basketOf(line({ priceChanged: true, currentUnitPricePence: 13000 })),
    );
    expect(change).toMatchObject({ previous: "£120.00", current: "£130.00" });
  });

  it("ignores a flagged line with no live price to show", () => {
    expect(checkoutPriceChanges(basketOf(line({ priceChanged: true })))).toEqual([]);
  });
});
