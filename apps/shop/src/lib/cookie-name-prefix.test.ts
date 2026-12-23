import { afterEach, describe, expect, it, vi } from "vitest";

async function names() {
  vi.resetModules();
  const identity = await import("./shop-identity.server");
  const commerce = await import("./shop-commerce-cookies.server");
  const silent = await import("./silent-sign-in/config");
  const portal = await import("@auction/shop-portal/bff");
  return [
    identity.SHOP_IDENTITY_SESSION_COOKIE,
    identity.SHOP_IDENTITY_ID_TOKEN_COOKIE,
    commerce.SHOP_GUEST_ORDER_COOKIE,
    silent.SHOP_SILENT_NOTICE_COOKIE,
    portal.SHOP_BASKET_COOKIE,
    portal.SHOP_COMMERCE_CSRF_COOKIE,
  ];
}

afterEach(() => vi.unstubAllEnvs());

describe("shop cookie names", () => {
  it("are unchanged when no prefix is set", async () => {
    expect(await names()).toEqual([
      "shop_identity_session",
      "shop_identity_id_token",
      "shop_guest_order",
      "shop_sso_notice",
      "shop_basket_token",
      "shop_commerce_csrf",
    ]);
  });

  it("carry the prefix when one is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
    expect(await names()).toEqual([
      "lax-test-shop_identity_session",
      "lax-test-shop_identity_id_token",
      "lax-test-shop_guest_order",
      "lax-test-shop_sso_notice",
      "lax-test-shop_basket_token",
      "lax-test-shop_commerce_csrf",
    ]);
  });
});
