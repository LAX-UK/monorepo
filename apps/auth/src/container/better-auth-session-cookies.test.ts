import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildCookieHeaderForAuthorizationCodeCapture,
  buildSessionDataClearSetCookies,
  stripBetterAuthSessionCookies,
  withSessionDataClearedOnLogout,
} from "./better-auth-session-cookies.js";

describe("better-auth session cookies", () => {
  it("strips session_token and session_data including chunked names", () => {
    const raw =
      "better-auth.session_token=old; better-auth.session_data=cache; better-auth.session_data.0=chunk; shop=keep";
    expect(stripBetterAuthSessionCookies(raw)).toBe("shop=keep");
  });

  it("keeps request session_token when authorize response does not rotate it", () => {
    const header = buildCookieHeaderForAuthorizationCodeCapture(
      "better-auth.session_token=keep-me; better-auth.session_data=stale",
      null,
    );
    expect(header).toContain("better-auth.session_token=keep-me");
    expect(header).not.toContain("session_data");
  });

  it("appends session_data expiry when session_token is cleared on logout", () => {
    const response = new Response(null, {
      status: 302,
      headers: {
        "set-cookie": "better-auth.session_token=; Max-Age=0; Path=/; HttpOnly",
      },
    });
    const next = withSessionDataClearedOnLogout(response, "/api/auth/sign-out");
    const cookies = next.headers.getSetCookie?.() ?? [];
    expect(cookies.some((c) => c.startsWith("better-auth.session_data=; Max-Age=0"))).toBe(true);
    expect(buildSessionDataClearSetCookies(response).length).toBeGreaterThan(0);
  });
});

describe("better-auth session cookies under an environment cookie name prefix", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("strips only the prefixed names and leaves the other environment's cookies alone", () => {
    vi.stubEnv("COOKIE_NAME_PREFIX", "lax-test-");
    const raw =
      "lax-test-better-auth.session_token=a; __Secure-lax-test-better-auth.session_data.0=b; better-auth.session_token=live; shop=keep";
    expect(stripBetterAuthSessionCookies(raw)).toBe("better-auth.session_token=live; shop=keep");
  });

  it("expires the prefixed session_data when the prefixed session_token is cleared", () => {
    vi.stubEnv("COOKIE_NAME_PREFIX", "lax-test-");
    const response = new Response(null, {
      status: 302,
      headers: {
        "set-cookie": "__Secure-lax-test-better-auth.session_token=; Max-Age=0; Path=/; HttpOnly",
      },
    });
    const clears = buildSessionDataClearSetCookies(response);
    expect(clears.some((c) => c.startsWith("__Secure-lax-test-better-auth.session_data="))).toBe(
      true,
    );
  });
});
