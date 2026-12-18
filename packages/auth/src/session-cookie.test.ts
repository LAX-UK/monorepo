import { afterEach, describe, expect, it, vi } from "vitest";
import { readRequestSessionToken, readResponseSessionToken } from "./session-cookie.js";

const responseWith = (...cookies: string[]) => {
  const headers = new Headers();
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { headers });
};

describe("session cookie reader", () => {
  it("returns the token without its signature, however the cookie is named or encoded", () => {
    expect(
      readResponseSessionToken(
        responseWith(`better-auth.session_token=${encodeURIComponent("tok123.c2ln=")}; Path=/`),
      ),
    ).toBe("tok123");
    expect(
      readResponseSessionToken(responseWith("__Secure-better-auth.session_token=tok9.sig; Secure")),
    ).toBe("tok9");
  });

  it("ignores a line that clears the cookie and finds a later one that sets it", () => {
    const response = responseWith(
      "better-auth.session_token=; Max-Age=0; Path=/",
      "better-auth.session_token=fresh.sig; Path=/",
    );
    expect(readResponseSessionToken(response)).toBe("fresh");
    expect(
      readResponseSessionToken(responseWith("better-auth.session_token=; Max-Age=0; Path=/")),
    ).toBeNull();
  });

  it("returns null when no session cookie is set", () => {
    expect(readResponseSessionToken(responseWith("other=1; Path=/"))).toBeNull();
  });

  it("reads the same unsigned token from a request, so the two can be compared", () => {
    const request = new Request("https://auth.test", {
      headers: { cookie: "a=1; __Secure-better-auth.session_token=tok9.sig; b=2" },
    });
    expect(readRequestSessionToken(request)).toBe("tok9");
    expect(readRequestSessionToken(new Request("https://auth.test"))).toBeNull();
  });
});

describe("session cookie reader under an environment cookie name prefix", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads only the prefixed Better Auth cookie when a prefix is set", () => {
    vi.stubEnv("COOKIE_NAME_PREFIX", "lax-test-");
    expect(
      readResponseSessionToken(
        responseWith("__Secure-lax-test-better-auth.session_token=tok1.sig; Secure"),
      ),
    ).toBe("tok1");
    expect(readResponseSessionToken(responseWith("better-auth.session_token=live.sig"))).toBeNull();
    const request = new Request("https://x.test", {
      headers: {
        cookie: "better-auth.session_token=live.sig; lax-test-better-auth.session_token=t.sig",
      },
    });
    expect(readRequestSessionToken(request)).toBe("t");
  });

  it("keeps the plain names when no prefix is set", () => {
    expect(readResponseSessionToken(responseWith("better-auth.session_token=a.sig"))).toBe("a");
    expect(
      readResponseSessionToken(responseWith("lax-test-better-auth.session_token=a.sig")),
    ).toBeNull();
  });
});
