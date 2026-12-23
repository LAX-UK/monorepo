import { beforeEach, describe, expect, it, vi } from "vitest";

const recheckCheckoutPrices = vi.fn();
const shopCommerceRequest = vi.fn();
const fetchShopCommerceCsrfForMutation = vi.fn();
const fetchShopBasket = vi.fn();
const setBasketLineQuantity = vi.fn();
const addMerchandiseVariantToBasket = vi.fn();

vi.mock("@/lib/checkout/checkout-price-recheck.server", () => ({ recheckCheckoutPrices }));
vi.mock("@/lib/shop-commerce-request.server", () => ({ shopCommerceRequest }));
vi.mock("@/lib/shop-commerce-mutation.server", () => ({ fetchShopCommerceCsrfForMutation }));
vi.mock("@/lib/shop-commerce.server", () => ({ fetchShopBasket }));
vi.mock("@/app/actions/basket.actions", () => ({
  setBasketLineQuantity,
  addMerchandiseVariantToBasket,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "shop.lax.art" }) }));

const CHANGE = { lineId: "l1", title: "Warm Basket", previous: "£120.00", current: "£135.00" };

beforeEach(() => {
  for (const mock of [
    recheckCheckoutPrices,
    shopCommerceRequest,
    fetchShopCommerceCsrfForMutation,
    fetchShopBasket,
    setBasketLineQuantity,
    addMerchandiseVariantToBasket,
  ]) {
    mock.mockReset();
  }
  fetchShopCommerceCsrfForMutation.mockResolvedValue({ ok: true, token: "csrf" });
  shopCommerceRequest.mockResolvedValue(
    new Response(
      JSON.stringify({
        orderId: "00000000-0000-4000-8000-000000000001",
        checkoutUrl: "https://pay.example/session",
        expiresAt: "2026-12-01T00:00:00.000Z",
      }),
      { status: 200 },
    ),
  );
});

describe("starting payment rechecks the price", () => {
  it("account checkout with an unchanged price starts payment", async () => {
    recheckCheckoutPrices.mockResolvedValue([]);
    const { startCheckout } = await import("./checkout.actions.js");
    const result = await startCheckout({ basketId: "b1", fulfilment: "collect_new_cavendish" });
    expect(result).toEqual({ kind: "redirect", checkoutUrl: "https://pay.example/session" });
    expect(shopCommerceRequest).toHaveBeenCalledTimes(1);
  });

  it("account checkout with a changed price does not start payment", async () => {
    recheckCheckoutPrices.mockResolvedValue([CHANGE]);
    const { startCheckout } = await import("./checkout.actions.js");
    const result = await startCheckout({ basketId: "b1", fulfilment: "collect_new_cavendish" });
    expect(result).toEqual({ kind: "price_changed", changes: [CHANGE] });
    expect(shopCommerceRequest).not.toHaveBeenCalled();
  });

  it("guest checkout with a changed price does not place the order", async () => {
    recheckCheckoutPrices.mockResolvedValue([CHANGE]);
    const { startGuestCheckout } = await import("./guest-checkout.actions.js");
    const result = await startGuestCheckout({
      basketId: "b1",
      email: "ada@example.com",
      name: "Ada",
      marketingConsent: false,
      fulfilment: "collect_new_cavendish",
    });
    expect(result).toEqual({ kind: "price_changed", changes: [CHANGE] });
    expect(shopCommerceRequest).not.toHaveBeenCalled();
  });

  it("guest checkout with an unchanged price places the order", async () => {
    recheckCheckoutPrices.mockResolvedValue([]);
    const { startGuestCheckout } = await import("./guest-checkout.actions.js");
    const result = await startGuestCheckout({
      basketId: "b1",
      email: "ada@example.com",
      name: "Ada",
      marketingConsent: false,
      fulfilment: "collect_new_cavendish",
    });
    expect(result).toEqual({ kind: "redirect", checkoutUrl: "https://pay.example/session" });
  });
});

describe("confirmCheckoutPrices", () => {
  const basket = (lines: unknown[]) => ({
    status: "ok",
    data: { basketId: "b1", lines },
  });

  it("re-adds each changed line at its quantity and leaves the rest", async () => {
    fetchShopBasket.mockResolvedValue(
      basket([
        { priceChanged: true, artworkSlug: "warm-basket", productVariantId: null, quantity: 2 },
        { priceChanged: true, artworkSlug: null, productVariantId: "v1", quantity: 1 },
        { priceChanged: false, artworkSlug: "other", productVariantId: null, quantity: 1 },
      ]),
    );
    setBasketLineQuantity.mockResolvedValue({ ok: true });
    addMerchandiseVariantToBasket.mockResolvedValue({ ok: true });
    const { confirmCheckoutPrices } = await import("./checkout-price.actions.js");
    expect(await confirmCheckoutPrices()).toEqual({ ok: true });
    expect(setBasketLineQuantity).toHaveBeenCalledTimes(1);
    expect(setBasketLineQuantity).toHaveBeenCalledWith("warm-basket", 2);
    expect(addMerchandiseVariantToBasket).toHaveBeenCalledWith("v1", 1);
  });

  it("touches an artwork line and a variant line in one confirmation, and reports a variant failure", async () => {
    fetchShopBasket.mockResolvedValue(
      basket([
        { priceChanged: true, artworkSlug: "warm-basket", productVariantId: null, quantity: 1 },
        { priceChanged: true, artworkSlug: null, productVariantId: "v1", quantity: 3 },
      ]),
    );
    setBasketLineQuantity.mockResolvedValue({ ok: true });
    addMerchandiseVariantToBasket.mockResolvedValue({
      ok: false,
      error: { code: "shop.out_of_stock" },
    });
    const { confirmCheckoutPrices } = await import("./checkout-price.actions.js");
    expect(await confirmCheckoutPrices()).toMatchObject({ ok: false });
    expect(setBasketLineQuantity).toHaveBeenCalledWith("warm-basket", 1);
    expect(addMerchandiseVariantToBasket).toHaveBeenCalledWith("v1", 3);
  });

  it("reports a refusal instead of claiming the prices were updated", async () => {
    fetchShopBasket.mockResolvedValue(
      basket([{ priceChanged: true, artworkSlug: "a", productVariantId: null, quantity: 1 }]),
    );
    setBasketLineQuantity.mockResolvedValue({ ok: false, error: { code: "shop.out_of_stock" } });
    const { confirmCheckoutPrices } = await import("./checkout-price.actions.js");
    const result = await confirmCheckoutPrices();
    expect(result).toMatchObject({ ok: false });
  });

  it("fails clearly when the basket cannot be read", async () => {
    fetchShopBasket.mockResolvedValue({ status: "failed" });
    const { confirmCheckoutPrices } = await import("./checkout-price.actions.js");
    expect(await confirmCheckoutPrices()).toMatchObject({ ok: false });
  });
});
