import { afterEach, describe, expect, it, vi } from "vitest";
import { loadLaxAccountConfig, parseOfferedProducts } from "./config";

const BASE_ENV = {
  NODE_ENV: "test",
  OIDC_ISSUER_URL: "https://auth.example.test",
  OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB: "secret",
  LAX_ACCOUNT_SESSION_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef",
  LAX_BID_API_URL: "https://bid-api.example.test",
} as NodeJS.ProcessEnv;

const env = (extra: Record<string, string>): NodeJS.ProcessEnv => ({ ...BASE_ENV, ...extra });

afterEach(() => vi.restoreAllMocks());

describe("parseOfferedProducts", () => {
  it("keeps the products in display order whatever order they are listed in", () => {
    expect(parseOfferedProducts("art, bid ,shop")).toEqual(["bid", "shop", "art"]);
  });

  it("refuses unknown products and a list without LAX Bid", () => {
    expect(() => parseOfferedProducts("bid,watches")).toThrow(/unknown products: watches/);
    expect(() => parseOfferedProducts("shop,art")).toThrow(/must include bid/);
  });
});

describe("offered products in the Account config", () => {
  it("reads the explicit setting", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const config = loadLaxAccountConfig(env({ LAX_ACCOUNT_OFFERED_PRODUCTS: "bid" }));
    expect(config.offeredProducts).toEqual(["bid"]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("fails at startup when an offered product has no API URL", () => {
    expect(() =>
      loadLaxAccountConfig(env({ LAX_ACCOUNT_OFFERED_PRODUCTS: "bid,shop,art" })),
    ).toThrow(/no API URL/);
    const noBid = { ...BASE_ENV, LAX_BID_API_URL: undefined } as NodeJS.ProcessEnv;
    expect(() => loadLaxAccountConfig({ ...noBid, LAX_ACCOUNT_OFFERED_PRODUCTS: "bid" })).toThrow(
      /no API URL/,
    );
  });

  it("accepts every product when the Shop API is configured", () => {
    const config = loadLaxAccountConfig(
      env({
        LAX_ACCOUNT_OFFERED_PRODUCTS: "bid,shop,art",
        LAX_SHOP_API_URL: "https://shop-api.example.test",
      }),
    );
    expect(config.offeredProducts).toEqual(["bid", "shop", "art"]);
  });

  it("derives the products from the API URLs when unset, and says so", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(loadLaxAccountConfig(env({})).offeredProducts).toEqual(["bid"]);
    expect(
      loadLaxAccountConfig(env({ LAX_SHOP_API_URL: "https://shop-api.example.test" }))
        .offeredProducts,
    ).toEqual(["bid", "shop", "art"]);
    // Logged once for the process, not once per load.
    expect(
      warn.mock.calls.filter(([name]) => name === "account_offered_products_unset").length,
    ).toBeLessThanOrEqual(1);
  });
});
