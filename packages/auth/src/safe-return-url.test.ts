import { describe, expect, it } from "vitest";
import { isSafeHostedReturnPath, resolveHostedReturnUrl } from "./safe-return-url.js";

const CONTROL_FORMS: ReadonlyArray<readonly [string, string]> = [
  ["a tab", "/\t/other.invalid/"],
  ["a newline", "/\n/other.invalid/"],
  ["CRLF", "/\r\n/other.invalid/"],
  ["a NUL", "/\u0000/other.invalid/"],
  ["DEL", "/\u007f/other.invalid/"],
  ["an encoded tab", "/%09/other.invalid/"],
  ["an encoded CRLF", "/%0d%0a/other.invalid/"],
  ["a double-encoded newline", "/%250a/other.invalid/"],
];

describe("issuer-hosted return paths with control characters", () => {
  it.each(CONTROL_FORMS)("isSafeHostedReturnPath rejects %s", (_name, value) => {
    expect(isSafeHostedReturnPath(value)).toBe(false);
  });

  it.each(CONTROL_FORMS)("resolveHostedReturnUrl falls back for %s", (_name, value) => {
    expect(resolveHostedReturnUrl(value, "/account")).toBe("/account");
  });

  it("still accepts an ordinary path", () => {
    expect(isSafeHostedReturnPath("/account/security?tab=passkeys")).toBe(true);
    expect(resolveHostedReturnUrl("/account/security?tab=passkeys")).toBe(
      "/account/security?tab=passkeys",
    );
  });
});
