import { afterEach, describe, expect, it } from "vitest";
import {
  assertCookieNamePrefix,
  betterAuthCookiePrefix,
  betterAuthCookieSource,
  cookieName,
  cookieNamePrefix,
  cookieNameWith,
  parseCookieNamePrefix,
  stripCookieNamePrefix,
} from "./cookie-names.js";

const KEYS = ["COOKIE_NAME_PREFIX", "NEXT_PUBLIC_COOKIE_NAME_PREFIX"] as const;

afterEach(() => {
  for (const key of KEYS) delete process.env[key];
});

describe("cookie names with no prefix configured", () => {
  it("leaves every name exactly as it is today", () => {
    expect(cookieNamePrefix()).toBe("");
    expect(cookieName("lax_theme")).toBe("lax_theme");
    expect(cookieName("__Host-lax_device")).toBe("__Host-lax_device");
    expect(cookieName("__Secure-x")).toBe("__Secure-x");
    expect(betterAuthCookiePrefix()).toBe("better-auth");
    expect(
      new RegExp(`^${betterAuthCookieSource("session_token")}$`).test("better-auth.session_token"),
    ).toBe(true);
    expect(
      new RegExp(`^${betterAuthCookieSource("session_token")}$`).test(
        "__Secure-better-auth.session_token",
      ),
    ).toBe(true);
  });

  it("treats an empty value as unset", () => {
    process.env.COOKIE_NAME_PREFIX = "";
    process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX = "";
    expect(cookieNamePrefix()).toBe("");
    expect(assertCookieNamePrefix()).toBe("");
    expect(cookieName("lax_tz")).toBe("lax_tz");
  });
});

describe("cookie names with a prefix configured", () => {
  it("prepends the prefix", () => {
    process.env.COOKIE_NAME_PREFIX = "lax-test-";
    expect(cookieName("lax_theme")).toBe("lax-test-lax_theme");
    expect(cookieName("_lax_attr")).toBe("lax-test-_lax_attr");
  });

  it("keeps __Secure- and __Host- first", () => {
    process.env.COOKIE_NAME_PREFIX = "lax-test-";
    expect(cookieName("__Host-lax_device")).toBe("__Host-lax-test-lax_device");
    expect(cookieName("__Secure-shop")).toBe("__Secure-lax-test-shop");
  });

  it("reads the build-time twin when only it is set", () => {
    process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX = "lax-test-";
    expect(cookieName("lax_tz")).toBe("lax-test-lax_tz");
  });

  it("accepts the same value in both", () => {
    process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX = "lax-test-";
    process.env.COOKIE_NAME_PREFIX = "lax-test-";
    expect(assertCookieNamePrefix()).toBe("lax-test-");
    expect(cookieNamePrefix()).toBe("lax-test-");
  });

  it("requires a Next.js app's runtime and build values to be the same", () => {
    process.env.COOKIE_NAME_PREFIX = "lax-test-";
    expect(() => assertCookieNamePrefix({ browser: true })).toThrow(/same value/);
    process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX = "lax-test-";
    expect(assertCookieNamePrefix({ browser: true })).toBe("lax-test-");
    process.env.COOKIE_NAME_PREFIX = "";
    expect(() => assertCookieNamePrefix({ browser: true })).toThrow(/same value/);
    Reflect.deleteProperty(process.env, "NEXT_PUBLIC_COOKIE_NAME_PREFIX");
    expect(assertCookieNamePrefix({ browser: true })).toBe("");
  });

  it("fails start-up on two different values or an invalid one", () => {
    process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX = "lax-test-";
    process.env.COOKIE_NAME_PREFIX = "lax-other-";
    expect(() => assertCookieNamePrefix()).toThrow(/differ/);
    Reflect.deleteProperty(process.env, "NEXT_PUBLIC_COOKIE_NAME_PREFIX");
    process.env.COOKIE_NAME_PREFIX = "lax-test";
    expect(() => assertCookieNamePrefix()).toThrow(/COOKIE_NAME_PREFIX/);
    process.env.COOKIE_NAME_PREFIX = " lax-test-";
    expect(() => assertCookieNamePrefix()).toThrow(/COOKIE_NAME_PREFIX/);
  });

  it("prefixes Better Auth", () => {
    process.env.COOKIE_NAME_PREFIX = "lax-test-";
    expect(betterAuthCookiePrefix()).toBe("lax-test-better-auth");
    const source = new RegExp(`^${betterAuthCookieSource("session_token")}$`);
    expect(source.test("lax-test-better-auth.session_token")).toBe(true);
    expect(source.test("__Secure-lax-test-better-auth.session_token")).toBe(true);
    expect(source.test("better-auth.session_token")).toBe(false);
  });
});

describe("parseCookieNamePrefix", () => {
  it.each(["lax-test-", "t-", "A1-b2-"])("accepts %s", (value) => {
    expect(parseCookieNamePrefix(value)).toBe(value);
  });

  it.each(["lax-test", "lax_test-", "-", "-x-", "lax test-", "lax;-", "lax.-", "lax=-"])(
    "rejects %s",
    (value) => {
      expect(() => parseCookieNamePrefix(value)).toThrow(/COOKIE_NAME_PREFIX/);
    },
  );
});

describe("stripCookieNamePrefix", () => {
  it("returns every name unchanged when no prefix is set", () => {
    expect(stripCookieNamePrefix("lax_tz")).toBe("lax_tz");
    expect(stripCookieNamePrefix("__Host-lax_device")).toBe("__Host-lax_device");
  });

  it("takes the prefix off our names, after any __Host- marker, and leaves others", () => {
    process.env.COOKIE_NAME_PREFIX = "lax-test-";
    expect(stripCookieNamePrefix("lax-test-lax_tz")).toBe("lax_tz");
    expect(stripCookieNamePrefix("__Host-lax-test-lax_device")).toBe("__Host-lax_device");
    expect(stripCookieNamePrefix("lax_tz")).toBe("lax_tz");
    expect(stripCookieNamePrefix("_ga")).toBe("_ga");
  });
});

describe("cookieNameWith", () => {
  it("applies an explicit prefix, after any marker", () => {
    expect(cookieNameWith("lax_tz", "x-")).toBe("x-lax_tz");
    expect(cookieNameWith("__Host-a", "x-")).toBe("__Host-x-a");
    expect(cookieNameWith("lax_tz", "")).toBe("lax_tz");
  });
});
