import { afterEach, describe, expect, it, vi } from "vitest";

async function names() {
  vi.resetModules();
  const m = await import("./session-cookie");
  return [
    m.shopAdminSessionCookie({ NODE_ENV: "production" }),
    m.shopAdminSessionCookie({ NODE_ENV: "development" }),
    ...m.SHOP_ADMIN_SESSION_COOKIE_NAMES,
    m.SHOP_ADMIN_CSRF_COOKIE,
    m.SHOP_ADMIN_LOGIN_COOKIE,
    m.SHOP_ADMIN_LOGIN_ATTEMPT_COOKIE,
    m.SHOP_ADMIN_LOGIN_RETRY_COOKIE,
  ];
}

afterEach(() => vi.unstubAllEnvs());

describe("shop admin cookie names", () => {
  it("are unchanged when no prefix is set", async () => {
    expect(await names()).toEqual([
      "__Host-lax-shop-admin-session",
      "lax-shop-admin-session",
      "__Host-lax-shop-admin-session",
      "lax-shop-admin-session",
      "lax-shop-admin-csrf",
      "lax-shop-admin-login-pending",
      "lax-shop-admin-login-attempt",
      "lax-shop-admin-login-retry",
    ]);
  });

  it("carry the prefix, after __Host-, when one is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
    expect(await names()).toEqual([
      "__Host-lax-test-lax-shop-admin-session",
      "lax-test-lax-shop-admin-session",
      "__Host-lax-test-lax-shop-admin-session",
      "lax-test-lax-shop-admin-session",
      "lax-test-lax-shop-admin-csrf",
      "lax-test-lax-shop-admin-login-pending",
      "lax-test-lax-shop-admin-login-attempt",
      "lax-test-lax-shop-admin-login-retry",
    ]);
  });
});
