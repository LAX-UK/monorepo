import { afterEach, describe, expect, it, vi } from "vitest";

async function names() {
  vi.resetModules();
  const session = await import("./session-cookie");
  const origin = await import("./origin-product");
  const policy = session.accountCookiePolicy("https://account.example");
  const local = session.accountCookiePolicy("http://localhost:3030");
  return [
    session.LAX_ACCOUNT_LOGIN_COOKIE,
    session.LAX_ACCOUNT_LOGIN_RETRY_COOKIE,
    origin.ORIGIN_PRODUCT_COOKIE,
    policy.sessionCookie,
    policy.loginCookie,
    local.sessionCookie,
    local.loginCookie,
  ];
}

afterEach(() => vi.unstubAllEnvs());

describe("account cookie names", () => {
  it("are unchanged when no prefix is set", async () => {
    expect(await names()).toEqual([
      "lax-account-login-pending",
      "lax-account-login-retry",
      "lax-account-origin-product",
      "__Host-lax-account-session",
      "__Host-lax-account-login",
      "lax-account-session",
      "lax-account-login",
    ]);
  });

  it("carry the prefix, after __Host-, when one is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_COOKIE_NAME_PREFIX", "lax-test-");
    expect(await names()).toEqual([
      "lax-test-lax-account-login-pending",
      "lax-test-lax-account-login-retry",
      "lax-test-lax-account-origin-product",
      "__Host-lax-test-lax-account-session",
      "__Host-lax-test-lax-account-login",
      "lax-test-lax-account-session",
      "lax-test-lax-account-login",
    ]);
  });
});
