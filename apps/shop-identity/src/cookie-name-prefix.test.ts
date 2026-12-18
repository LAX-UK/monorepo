import { afterEach, describe, expect, it, vi } from "vitest";

async function names() {
  vi.resetModules();
  const session = await import("./session.js");
  const csrf = await import("./commerce-csrf.js");
  const guest = await import("./guest-order-cookie.js");
  const basket = await import("./basket-cookie.js");
  const silent = await import("./silent-sign-in-cookies.js");
  return [
    session.SESSION_COOKIE_NAME,
    session.OIDC_ID_TOKEN_COOKIE_NAME,
    session.SHOP_TOKEN_UPGRADE_COOKIE_NAME,
    session.SHOP_AUTH_ATTEMPT_COOKIE_NAME,
    csrf.SHOP_COMMERCE_CSRF_COOKIE,
    guest.SHOP_GUEST_ORDER_COOKIE_NAME,
    basket.SHOP_BASKET_COOKIE_NAME,
    ...Object.values(silent.SHOP_SILENT_SSO_COOKIE_NAMES),
  ];
}

afterEach(() => vi.unstubAllEnvs());

describe("shop identity cookie names", () => {
  it("are unchanged when no prefix is set", async () => {
    expect(await names()).toEqual([
      "shop_identity_session",
      "shop_identity_id_token",
      "shop_token_upgrade",
      "shop_auth_attempt",
      "shop_commerce_csrf",
      "shop_guest_order",
      "shop_basket_token",
      "shop_sso_probe",
      "shop_sso_quiet",
      "shop_sso_suppressed",
      "shop_sso_notice",
    ]);
  });

  it("carry the prefix when one is set", async () => {
    vi.stubEnv("COOKIE_NAME_PREFIX", "lax-test-");
    const prefixed = await names();
    expect(prefixed).toHaveLength(11);
    for (const name of prefixed) expect(name).toMatch(/^lax-test-shop_/);
  });
});
