import { describe, expect, it } from "vitest";
import {
  buildMagicLinkExpiredCallbackUrl,
  buildMagicLinkSetPasswordCallbackUrl,
  isSafeMagicLinkNextPath,
} from "./magic-link-callback.js";

describe("magic-link-callback", () => {
  it("rejects unsafe next paths", () => {
    expect(isSafeMagicLinkNextPath("/login")).toBe(false);
    expect(isSafeMagicLinkNextPath("//evil.com")).toBe(false);
    expect(isSafeMagicLinkNextPath("https://evil.com")).toBe(false);
  });

  it("builds set-password callback with optional next", () => {
    expect(buildMagicLinkSetPasswordCallbackUrl("https://lax.bid/", "/home")).toBe(
      "https://lax.bid/auth/activate/set-password?next=%2Fhome",
    );
    expect(buildMagicLinkSetPasswordCallbackUrl("https://lax.bid", "/login")).toBe(
      "https://lax.bid/auth/activate/set-password",
    );
  });

  it("builds expired callback", () => {
    expect(buildMagicLinkExpiredCallbackUrl("https://lax.bid/")).toBe(
      "https://lax.bid/auth/activate/expired",
    );
  });
});

describe("isSafeMagicLinkNextPath hardening", () => {
  it.each([
    ["a tab between slashes", "/\t/other.invalid/"],
    ["a newline", "/\n/other.invalid/"],
    ["CRLF", "/\r\n/other.invalid/"],
    ["a NUL", "/\u0000/other.invalid/"],
    ["DEL", "/\u007f/other.invalid/"],
    ["an encoded tab", "/%09/other.invalid/"],
    ["an encoded CRLF", "/%0d%0a/other.invalid/"],
    ["a double-encoded newline", "/%250a/other.invalid/"],
    ["a double-encoded double slash", "/%252F%252Fother.invalid"],
    ["an encoded backslash", "/%5Cother.invalid"],
    ["a double-encoded backslash", "/%255Cother.invalid"],
  ])("rejects %s", (_name, value) => {
    expect(isSafeMagicLinkNextPath(value)).toBe(false);
  });

  it("does not put an unsafe next into the set-password callback", () => {
    expect(buildMagicLinkSetPasswordCallbackUrl("https://lax.bid", "/\t/other.invalid/")).toBe(
      "https://lax.bid/auth/activate/set-password",
    );
  });

  it("still accepts an ordinary path with a query string", () => {
    expect(isSafeMagicLinkNextPath("/account/security?tab=passkeys")).toBe(true);
  });
});
