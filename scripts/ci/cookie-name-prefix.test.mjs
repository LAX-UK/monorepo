import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cookieName, cookieNamePrefix, hostCookieNamePattern } from "./cookie-name-prefix.mjs";

describe("cookie names under COOKIE_NAME_PREFIX", () => {
  it("leaves every name alone when unset or empty", () => {
    assert.equal(cookieName("lax-bid-session", {}), "lax-bid-session");
    assert.equal(cookieName("lax-bid-session", { COOKIE_NAME_PREFIX: "" }), "lax-bid-session");
  });

  it("puts the prefix after a __Secure- or __Host- marker, as the shared helper does", () => {
    const env = { COOKIE_NAME_PREFIX: "lax-test-" };
    assert.equal(cookieName("lax-bid-session", env), "lax-test-lax-bid-session");
    assert.equal(cookieName("__Host-lax_device", env), "__Host-lax-test-lax_device");
    assert.equal(cookieName("__Secure-x", env), "__Secure-lax-test-x");
  });

  it("rejects a value the services would reject", () => {
    for (const value of ["lax-test- ", " lax-test-", "lax-test", "lax_test-", " "]) {
      assert.throws(() => cookieNamePrefix({ COOKIE_NAME_PREFIX: value }), /COOKIE_NAME_PREFIX/);
    }
  });

  it("matches only this environment's cookie, with or without __Host-", () => {
    const test = hostCookieNamePattern("lax-bid-session", { COOKIE_NAME_PREFIX: "lax-test-" });
    assert.ok(test.test("lax-test-lax-bid-session"));
    assert.ok(test.test("__Host-lax-test-lax-bid-session"));
    assert.ok(!test.test("lax-bid-session"));
    assert.ok(!test.test("__Host-lax-bid-session"));
    const live = hostCookieNamePattern("lax-bid-session", {});
    assert.ok(live.test("lax-bid-session"));
    assert.ok(live.test("__Host-lax-bid-session"));
    assert.ok(!live.test("lax-test-lax-bid-session"));
  });
});
